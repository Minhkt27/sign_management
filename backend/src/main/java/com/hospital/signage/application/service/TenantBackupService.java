package com.hospital.signage.application.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hospital.signage.application.port.in.TenantBackupUseCase;
import com.hospital.signage.application.port.out.FileStoragePort;
import com.hospital.signage.application.port.out.TenantBackupPort;
import com.hospital.signage.application.port.out.TenantBackupPort.TenantExportData;
import com.hospital.signage.application.port.out.TenantRestorePort;
import com.hospital.signage.domain.model.Hospital;
import com.hospital.signage.infrastructure.backup.BackupCrypto;
import com.hospital.signage.infrastructure.security.HospitalContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/**
 * Sao lưu riêng từng viện — Increment 1: XUẤT. Dựng gói {@code .sigbak} đã mã hóa gồm:
 * <ul>
 *   <li>{@code manifest.json} — phiên bản lược đồ, id/mã viện, thời điểm, số dòng mỗi bảng,</li>
 *   <li>{@code data/<bảng>.json} — mảng JSON các dòng (gồm cả bản xóa mềm),</li>
 *   <li>{@code images/<object>} — bytes ảnh biển báo + sơ đồ tầng kéo từ kho lưu trữ.</li>
 * </ul>
 *
 * <p>Toàn bộ đọc DB bọc trong {@link HospitalContext#runAsSystem} để bỏ qua RLS (việc xuyên viện,
 * chỉ SUPER_ADMIN). Gói được mã hóa AES-GCM bằng passphrase người dùng tự giữ — app không lưu
 * khóa. Ghi ra tệp tạm trên đĩa (không giữ cả gói trong RAM) để tầng web stream rồi tự xóa.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class TenantBackupService implements TenantBackupUseCase {

    private static final int MIN_PASSPHRASE_LENGTH = 10;
    private static final int FORMAT_VERSION = 1;
    private static final DateTimeFormatter FILE_TS =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmm").withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    private final TenantBackupPort tenantBackupPort;
    private final TenantRestorePort tenantRestorePort;
    private final FileStoragePort fileStoragePort;
    private final com.hospital.signage.application.port.in.HospitalUseCase hospitalUseCase;
    // ObjectMapper nội bộ: ứng dụng không khai báo bean ObjectMapper; ở đây chỉ dùng để đọc/ghi
    // manifest + mảng JSON thô, không cần cấu hình riêng nên tự tạo là đủ và an toàn.
    private final ObjectMapper objectMapper = new ObjectMapper();

    /** Thư mục server lưu bản chụp an toàn trước khi khôi phục. Rỗng → dùng tmp/sign-backups. */
    @Value("${app.backup.safety-dir:}")
    private String safetyDirProp;

    @Override
    public BackupArchive exportHospital(long hospitalId, char[] passphrase) {
        if (passphrase == null || passphrase.length < MIN_PASSPHRASE_LENGTH) {
            throw new IllegalArgumentException(
                    "Passphrase phải dài ít nhất " + MIN_PASSPHRASE_LENGTH + " ký tự.");
        }
        try {
            // Đọc dưới ngữ cảnh SYSTEM: vừa để thấy được viện bất kỳ (RLS), vừa gom dữ liệu xuyên viện.
            Hospital hospital = HospitalContext.runAsSystem(() ->
                    hospitalUseCase.getHospitalById(hospitalId).orElseThrow(() ->
                            new IllegalArgumentException("Không tìm thấy bệnh viện id=" + hospitalId)));

            TenantExportData data = HospitalContext.runAsSystem(() ->
                    tenantBackupPort.exportHospital(hospitalId));

            Path tempFile = createTempFile();
            try (OutputStream fileOut = new BufferedOutputStream(Files.newOutputStream(tempFile));
                 OutputStream encrypted = BackupCrypto.wrapEncrypt(passphrase, fileOut);
                 ZipOutputStream zip = new ZipOutputStream(encrypted)) {

                Set<String> imageObjects = distinctObjectNames(data.imageUrls());
                writeManifest(zip, data, hospital, imageObjects.size());
                writeTables(zip, data);
                writeImages(zip, imageObjects);
            } catch (Exception e) {
                deleteQuietly(tempFile);
                throw new IllegalStateException("Tạo gói sao lưu thất bại: " + e.getMessage(), e);
            }

            log.info("Đã xuất gói sao lưu viện id={} (mã {}): {} bảng.",
                    hospitalId, hospital.getShortCode(), data.tables().size());
            return new BackupArchive(tempFile, buildFilename(hospital));
        } finally {
            // Xóa passphrase khỏi RAM ngay khi xong, dù thành công hay lỗi.
            Arrays.fill(passphrase, '\0');
        }
    }

    @Override
    public RestoreSummary restoreHospital(long hospitalId, InputStream encryptedArchive, char[] passphrase) {
        if (passphrase == null || passphrase.length < MIN_PASSPHRASE_LENGTH) {
            throw new IllegalArgumentException(
                    "Passphrase phải dài ít nhất " + MIN_PASSPHRASE_LENGTH + " ký tự.");
        }
        Path decryptedZip = null;
        try {
            // 1) Giải mã gói ra tệp ZIP tạm (giới hạn RAM). Sai passphrase → ném ở đây.
            decryptedZip = decryptToTempFile(encryptedArchive, passphrase);

            // 2) Đọc manifest + dữ liệu bảng.
            Archive archive = readArchive(decryptedZip);

            // 3) Kiểm tra khớp: định dạng, đúng viện, đúng phiên bản lược đồ (fail-fast trước khi chụp).
            validateManifest(archive.manifest(), hospitalId);
            String backupSchemaVersion = archive.manifest().path("appSchemaVersion").asText(null);
            String currentSchemaVersion = tenantRestorePort.currentSchemaVersion();
            if (backupSchemaVersion == null || !backupSchemaVersion.equals(currentSchemaVersion)) {
                throw new IllegalStateException("Gói sao lưu thuộc phiên bản lược đồ '" + backupSchemaVersion
                        + "', hệ thống đang '" + currentSchemaVersion + "'. Không thể khôi phục khi lệch phiên bản.");
            }

            Hospital hospital = HospitalContext.runAsSystem(() ->
                    hospitalUseCase.getHospitalById(hospitalId).orElseThrow(() ->
                            new IllegalArgumentException("Không tìm thấy bệnh viện id=" + hospitalId)));

            // 4) Chụp an toàn trạng thái HIỆN TẠI của viện trước khi ghi đè (dùng passphrase sao chép
            //    vì exportHospital xóa mảng passphrase sau khi dùng).
            String safetyFilename = takeSafetySnapshot(hospitalId, hospital, passphrase.clone());

            // 5) Khôi phục DB trong một transaction (runAsSystem bỏ RLS). Lệch lược đồ → ném, không xóa gì.
            TenantRestorePort.RestoreResult result = HospitalContext.runAsSystem(() ->
                    tenantRestorePort.restoreHospital(hospitalId, backupSchemaVersion, archive.tables()));

            // 6) Đẩy lại ảnh vào kho lưu trữ (ngoài transaction — MinIO không giao dịch). Lỗi ảnh
            //    không làm hỏng khôi phục DB; đẩy lại sau được.
            int[] imageCounts = restoreImages(decryptedZip);

            log.info("Đã khôi phục viện id={} (mã {}): {} bảng, {} ảnh (lỗi {}). Bản chụp an toàn: {}",
                    hospitalId, hospital.getShortCode(), result.insertedCounts().size(),
                    imageCounts[0], imageCounts[1], safetyFilename);

            return new RestoreSummary(hospitalId, result.insertedCounts(),
                    imageCounts[0], imageCounts[1], safetyFilename);
        } finally {
            deleteQuietly(decryptedZip);
            Arrays.fill(passphrase, '\0');
        }
    }

    private Path decryptToTempFile(InputStream encryptedArchive, char[] passphrase) {
        Path temp;
        try {
            temp = Files.createTempFile("tenant-restore-", ".zip");
        } catch (IOException e) {
            throw new UncheckedIOException("Không tạo được tệp tạm khi giải mã gói", e);
        }
        try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(temp))) {
            BackupCrypto.decrypt(passphrase, encryptedArchive, out);
        } catch (javax.crypto.AEADBadTagException e) {
            deleteQuietly(temp);
            throw new IllegalArgumentException("Sai passphrase hoặc gói sao lưu bị hỏng.", e);
        } catch (IllegalArgumentException e) {
            deleteQuietly(temp);
            throw e;
        } catch (Exception e) {
            deleteQuietly(temp);
            throw new IllegalStateException("Giải mã gói sao lưu thất bại: " + e.getMessage(), e);
        }
        return temp;
    }

    /** Đọc manifest.json + mọi data/&lt;bảng&gt;.json thành map bảng → danh sách dòng JSON. */
    private Archive readArchive(Path zipFile) {
        try (ZipFile zip = new ZipFile(zipFile.toFile())) {
            ZipEntry manifestEntry = zip.getEntry("manifest.json");
            if (manifestEntry == null) {
                throw new IllegalArgumentException("Gói sao lưu không hợp lệ (thiếu manifest.json).");
            }
            JsonNode manifest;
            try (InputStream in = zip.getInputStream(manifestEntry)) {
                manifest = objectMapper.readTree(in.readAllBytes());
            }

            Map<String, List<String>> tables = new LinkedHashMap<>();
            var entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                if (!name.startsWith("data/") || !name.endsWith(".json")) continue;
                String table = name.substring("data/".length(), name.length() - ".json".length());
                try (InputStream in = zip.getInputStream(entry)) {
                    JsonNode array = objectMapper.readTree(in.readAllBytes());
                    List<String> rows = new ArrayList<>();
                    if (array.isArray()) {
                        array.forEach(row -> rows.add(row.toString()));
                    }
                    tables.put(table, rows);
                }
            }
            return new Archive(manifest, tables);
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (IOException e) {
            throw new IllegalArgumentException("Không đọc được gói sao lưu (tệp hỏng?): " + e.getMessage(), e);
        }
    }

    private void validateManifest(JsonNode manifest, long targetHospitalId) {
        int formatVersion = manifest.path("formatVersion").asInt(-1);
        if (formatVersion > FORMAT_VERSION) {
            throw new IllegalStateException("Gói sao lưu dùng định dạng mới hơn (v" + formatVersion
                    + ") hệ thống chưa hỗ trợ. Hãy cập nhật hệ thống.");
        }
        long backupHospitalId = manifest.path("hospitalId").asLong(-1);
        if (backupHospitalId != targetHospitalId) {
            throw new IllegalArgumentException("Gói này thuộc viện id=" + backupHospitalId
                    + ", không thể khôi phục vào viện id=" + targetHospitalId + ".");
        }
    }

    private String takeSafetySnapshot(long hospitalId, Hospital hospital, char[] passphrase) {
        BackupArchive snapshot = exportHospital(hospitalId, passphrase); // exportHospital tự xóa passphrase
        String filename = "pre-restore-" + safeCode(hospital) + "-" + FILE_TS.format(Instant.now()) + ".sigbak";
        Path safetyDir = resolveSafetyDir();
        Path target = safetyDir.resolve(filename);
        try {
            Files.move(snapshot.file(), target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            deleteQuietly(snapshot.file());
            throw new IllegalStateException("Không lưu được bản chụp an toàn trước khi khôi phục: " + e.getMessage(), e);
        }
        return filename;
    }

    /** @return [sốẢnhThành, sốẢnhLỗi] */
    private int[] restoreImages(Path zipFile) {
        int restored = 0;
        int failed = 0;
        try (ZipFile zip = new ZipFile(zipFile.toFile())) {
            var entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                if (!name.startsWith("images/") || entry.isDirectory()) continue;
                String objectName = name.substring("images/".length());
                if (objectName.isBlank()) continue;
                try (InputStream in = zip.getInputStream(entry)) {
                    fileStoragePort.store(objectName, in, entry.getSize(), contentTypeOf(objectName));
                    restored++;
                } catch (Exception e) {
                    failed++;
                    log.warn("Đẩy lại ảnh '{}' khi khôi phục thất bại: {}", objectName, e.getMessage());
                }
            }
        } catch (IOException e) {
            log.warn("Không mở được gói để đẩy lại ảnh: {}", e.getMessage());
        }
        return new int[]{restored, failed};
    }

    private Path resolveSafetyDir() {
        String dir = (safetyDirProp == null || safetyDirProp.isBlank())
                ? System.getProperty("java.io.tmpdir") + "/sign-backups"
                : safetyDirProp;
        Path path = Path.of(dir);
        try {
            Files.createDirectories(path);
        } catch (IOException e) {
            throw new UncheckedIOException("Không tạo được thư mục bản chụp an toàn: " + dir, e);
        }
        return path;
    }

    private String safeCode(Hospital hospital) {
        String code = hospital.getShortCode() == null ? "hospital" : hospital.getShortCode();
        return code.replaceAll("[^A-Za-z0-9_-]", "_");
    }

    private static String contentTypeOf(String objectName) {
        String lower = objectName.toLowerCase();
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    /** Nội dung đã giải nén từ gói: manifest + bảng → danh sách dòng JSON. */
    private record Archive(JsonNode manifest, Map<String, List<String>> tables) {}

    private void writeManifest(ZipOutputStream zip, TenantExportData data, Hospital hospital, int imageCount)
            throws IOException {
        Map<String, Integer> tableCounts = new LinkedHashMap<>();
        data.tables().forEach((table, rows) -> tableCounts.put(table, rows.size()));

        Map<String, Object> manifest = new LinkedHashMap<>();
        manifest.put("formatVersion", FORMAT_VERSION);
        manifest.put("appSchemaVersion", data.schemaVersion());
        manifest.put("hospitalId", data.hospitalId());
        manifest.put("hospitalShortCode", hospital.getShortCode());
        manifest.put("hospitalName", hospital.getName());
        manifest.put("exportedAt", Instant.now().toString());
        manifest.put("excludedTables", List.of("notifications"));
        manifest.put("tableRowCounts", tableCounts);
        manifest.put("imageCount", imageCount);

        putEntry(zip, "manifest.json", objectMapper.writerWithDefaultPrettyPrinter()
                .writeValueAsBytes(manifest));
    }

    private void writeTables(ZipOutputStream zip, TenantExportData data) throws IOException {
        for (Map.Entry<String, List<String>> entry : data.tables().entrySet()) {
            // Mỗi dòng đã là một chuỗi JSON (row_to_json) → ghép thành một mảng JSON hợp lệ.
            String json = "[" + String.join(",", entry.getValue()) + "]";
            putEntry(zip, "data/" + entry.getKey() + ".json", json.getBytes(StandardCharsets.UTF_8));
        }
    }

    private void writeImages(ZipOutputStream zip, Set<String> imageObjects) throws IOException {
        for (String objectName : imageObjects) {
            byte[] bytes;
            try {
                bytes = fileStoragePort.download(objectName);
            } catch (Exception e) {
                // Ảnh thiếu không làm hỏng cả gói — ghi log, bỏ qua. Khôi phục sẽ chỉ thiếu ảnh đó.
                log.warn("Bỏ qua ảnh '{}' khi sao lưu (không tải được): {}", objectName, e.getMessage());
                continue;
            }
            putEntry(zip, "images/" + objectName, bytes);
        }
    }

    /** URL ảnh thô → tên object (phần sau dấu '/' cuối), loại trùng, giữ thứ tự xuất hiện. */
    private Set<String> distinctObjectNames(List<String> imageUrls) {
        Set<String> objects = new LinkedHashSet<>();
        for (String url : imageUrls) {
            if (url == null || url.isBlank()) continue;
            int lastSlash = url.lastIndexOf('/');
            String objectName = lastSlash >= 0 ? url.substring(lastSlash + 1) : url;
            if (!objectName.isBlank()) {
                objects.add(objectName);
            }
        }
        return objects;
    }

    private void putEntry(ZipOutputStream zip, String name, byte[] content) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(content);
        zip.closeEntry();
    }

    private Path createTempFile() {
        try {
            return Files.createTempFile("tenant-backup-", ".sigbak");
        } catch (IOException e) {
            throw new UncheckedIOException("Không tạo được tệp tạm cho gói sao lưu", e);
        }
    }

    private void deleteQuietly(Path file) {
        if (file == null) return;
        try {
            Files.deleteIfExists(file);
        } catch (IOException e) {
            log.warn("Không xóa được tệp tạm gói sao lưu '{}': {}", file, e.getMessage());
        }
    }

    private String buildFilename(Hospital hospital) {
        String code = hospital.getShortCode() == null ? "hospital" : hospital.getShortCode();
        String safeCode = code.replaceAll("[^A-Za-z0-9_-]", "_");
        return "backup-" + safeCode + "-" + FILE_TS.format(Instant.now()) + ".sigbak";
    }
}
