package com.hospital.signage.application.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hospital.signage.application.port.in.HospitalUseCase;
import com.hospital.signage.application.port.in.TenantBackupUseCase.BackupArchive;
import com.hospital.signage.application.port.in.TenantBackupUseCase.RestoreSummary;
import com.hospital.signage.application.port.out.FileStoragePort;
import com.hospital.signage.application.port.out.TenantBackupPort;
import com.hospital.signage.application.port.out.TenantBackupPort.TenantExportData;
import com.hospital.signage.application.port.out.TenantRestorePort;
import com.hospital.signage.domain.model.Hospital;
import com.hospital.signage.infrastructure.backup.BackupCrypto;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TenantBackupServiceTest {

    @Mock private TenantBackupPort tenantBackupPort;
    @Mock private TenantRestorePort tenantRestorePort;
    @Mock private FileStoragePort fileStoragePort;
    @Mock private HospitalUseCase hospitalUseCase;

    private final ObjectMapper objectMapper = new ObjectMapper();

    private TenantBackupService service() {
        // Service tự tạo ObjectMapper nội bộ (app không có bean ObjectMapper) nên không truyền vào.
        return new TenantBackupService(
                tenantBackupPort, tenantRestorePort, fileStoragePort, hospitalUseCase);
    }

    private final byte[] imageBytes = "FAKE-PNG-BYTES".getBytes(StandardCharsets.UTF_8);

    private void stubHappyPath() throws Exception {
        when(hospitalUseCase.getHospitalById(2L)).thenReturn(Optional.of(
                Hospital.builder().id(2L).name("BV Thử Nghiệm").shortCode("BVTEST").build()));

        Map<String, List<String>> tables = new LinkedHashMap<>();
        tables.put("hospitals", List.of("{\"id\":2,\"name\":\"BV Thử Nghiệm\"}"));
        tables.put("assets", List.of(
                "{\"id\":\"uuid-1\",\"image_url\":\"http://minio/bucket/img1.jpg\"}",
                "{\"id\":\"uuid-2\",\"image_url\":null}"));
        TenantExportData data = new TenantExportData(2L, "31", tables,
                List.of("http://minio/bucket/img1.jpg", "http://minio/bucket/img1.jpg")); // trùng → gộp 1

        when(tenantBackupPort.exportHospital(2L)).thenReturn(data);
        lenient().when(fileStoragePort.download(anyString())).thenReturn(imageBytes);
    }

    /** Giải mã tệp gói rồi đọc toàn bộ entry ZIP ra map tên→nội dung. */
    private Map<String, byte[]> unpack(Path file, char[] passphrase) throws Exception {
        ByteArrayOutputStream zipBytes = new ByteArrayOutputStream();
        try (InputStream in = Files.newInputStream(file)) {
            BackupCrypto.decrypt(passphrase, in, zipBytes);
        }
        Map<String, byte[]> entries = new HashMap<>();
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes.toByteArray()))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entries.put(entry.getName(), zis.readAllBytes());
            }
        }
        return entries;
    }

    @Test
    void xuat_taoGoiMaHoa_chuaManifestBangVaAnh() throws Exception {
        stubHappyPath();

        BackupArchive archive = service().exportHospital(2L, "passphrase-xuat-1".toCharArray());
        try {
            assertThat(archive.filename()).startsWith("backup-BVTEST-").endsWith(".sigbak");

            Map<String, byte[]> entries = unpack(archive.file(), "passphrase-xuat-1".toCharArray());

            // Manifest đúng id, số dòng, số ảnh (đã gộp trùng còn 1).
            JsonNode manifest = objectMapper.readTree(entries.get("manifest.json"));
            assertThat(manifest.get("hospitalId").asLong()).isEqualTo(2L);
            assertThat(manifest.get("appSchemaVersion").asText()).isEqualTo("31");
            assertThat(manifest.get("hospitalShortCode").asText()).isEqualTo("BVTEST");
            assertThat(manifest.get("tableRowCounts").get("assets").asInt()).isEqualTo(2);
            assertThat(manifest.get("imageCount").asInt()).isEqualTo(1);
            assertThat(manifest.get("excludedTables").get(0).asText()).isEqualTo("notifications");

            // Dữ liệu bảng là mảng JSON hợp lệ.
            JsonNode assets = objectMapper.readTree(entries.get("data/assets.json"));
            assertThat(assets.isArray()).isTrue();
            assertThat(assets).hasSize(2);
            assertThat(entries).containsKey("data/hospitals.json");

            // Ảnh được đóng gói theo object name (phần sau dấu '/').
            assertThat(entries.get("images/img1.jpg")).isEqualTo(imageBytes);
        } finally {
            Files.deleteIfExists(archive.file());
        }
    }

    @Test
    void xuat_khongTimThayVien_nemLoi() {
        when(hospitalUseCase.getHospitalById(999L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service().exportHospital(999L, "passphrase-xuat-1".toCharArray()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Không tìm thấy bệnh viện");
    }

    @Test
    void xuat_passphraseQuaNgan_nemLoi() {
        assertThatThrownBy(() -> service().exportHospital(2L, "ngan".toCharArray()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("ít nhất");
    }

    @Test
    void xuat_anhThieuTrongKho_khongLamHongGoi() throws Exception {
        stubHappyPath();
        // Ảnh không tải được → bỏ qua, gói vẫn tạo thành công, chỉ thiếu entry ảnh.
        when(fileStoragePort.download(anyString())).thenThrow(new java.io.IOException("not found"));

        BackupArchive archive = service().exportHospital(2L, "passphrase-xuat-1".toCharArray());
        try {
            Map<String, byte[]> entries = unpack(archive.file(), "passphrase-xuat-1".toCharArray());
            assertThat(entries).containsKey("manifest.json");
            assertThat(entries).doesNotContainKey("images/img1.jpg");
        } finally {
            Files.deleteIfExists(archive.file());
        }
    }

    // ===================== KHÔI PHỤC =====================

    /** Dựng một gói .sigbak đã mã hóa trong bộ nhớ để kiểm thử luồng khôi phục. */
    private byte[] buildEncryptedArchive(long hospitalId, String schemaVersion,
            Map<String, List<String>> dataTables, Map<String, byte[]> images, char[] passphrase) throws Exception {
        ByteArrayOutputStream encrypted = new ByteArrayOutputStream();
        try (OutputStream enc = BackupCrypto.wrapEncrypt(passphrase, encrypted);
             ZipOutputStream zip = new ZipOutputStream(enc)) {
            Map<String, Object> manifest = new LinkedHashMap<>();
            manifest.put("formatVersion", 1);
            manifest.put("appSchemaVersion", schemaVersion);
            manifest.put("hospitalId", hospitalId);
            manifest.put("hospitalShortCode", "BVTEST");
            zip.putNextEntry(new ZipEntry("manifest.json"));
            zip.write(objectMapper.writeValueAsBytes(manifest));
            zip.closeEntry();

            for (var e : dataTables.entrySet()) {
                zip.putNextEntry(new ZipEntry("data/" + e.getKey() + ".json"));
                zip.write(("[" + String.join(",", e.getValue()) + "]").getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
            for (var e : images.entrySet()) {
                zip.putNextEntry(new ZipEntry("images/" + e.getKey()));
                zip.write(e.getValue());
                zip.closeEntry();
            }
        }
        return encrypted.toByteArray();
    }

    private void stubSafetySnapshot() throws Exception {
        when(hospitalUseCase.getHospitalById(2L)).thenReturn(Optional.of(
                Hospital.builder().id(2L).name("BV Thử Nghiệm").shortCode("BVTEST").build()));
        when(tenantBackupPort.exportHospital(2L)).thenReturn(new TenantExportData(
                2L, "31", new LinkedHashMap<>(Map.of("hospitals", List.of("{\"id\":2}"))), List.of()));
    }

    @Test
    @SuppressWarnings("unchecked")
    void khoiPhuc_hopLe_goiRestorePort_vaDayLaiAnh(@TempDir Path safetyDir) throws Exception {
        TenantBackupService svc = service();
        ReflectionTestUtils.setField(svc, "safetyDirProp", safetyDir.toString());
        stubSafetySnapshot();
        when(tenantRestorePort.currentSchemaVersion()).thenReturn("31");
        when(tenantRestorePort.restoreHospital(eq(2L), eq("31"), any())).thenReturn(
                new TenantRestorePort.RestoreResult(new LinkedHashMap<>(Map.of("assets", 2))));

        Map<String, List<String>> tables = new LinkedHashMap<>();
        tables.put("assets", List.of("{\"id\":\"u1\"}", "{\"id\":\"u2\"}"));
        byte[] archive = buildEncryptedArchive(2L, "31", tables,
                Map.of("img1.png", imageBytes), "passphrase-khoi-1".toCharArray());

        RestoreSummary summary = svc.restoreHospital(
                2L, new ByteArrayInputStream(archive), "passphrase-khoi-1".toCharArray());

        ArgumentCaptor<Map<String, List<String>>> cap = ArgumentCaptor.forClass(Map.class);
        verify(tenantRestorePort).restoreHospital(eq(2L), eq("31"), cap.capture());
        assertThat(cap.getValue().get("assets")).hasSize(2);

        verify(fileStoragePort).store(eq("img1.png"), any(), eq((long) imageBytes.length), eq("image/png"));

        assertThat(summary.insertedCounts()).containsEntry("assets", 2);
        assertThat(summary.imagesRestored()).isEqualTo(1);
        assertThat(summary.imagesFailed()).isZero();
        assertThat(summary.safetySnapshotFilename()).startsWith("pre-restore-BVTEST-").endsWith(".sigbak");
        assertThat(safetyDir.resolve(summary.safetySnapshotFilename())).exists();
    }

    @Test
    void khoiPhuc_saiVien_nemLoi_khongChamDB(@TempDir Path safetyDir) throws Exception {
        TenantBackupService svc = service();
        ReflectionTestUtils.setField(svc, "safetyDirProp", safetyDir.toString());
        byte[] archive = buildEncryptedArchive(2L, "31", Map.of(), Map.of(), "passphrase-khoi-1".toCharArray());

        assertThatThrownBy(() -> svc.restoreHospital(
                5L, new ByteArrayInputStream(archive), "passphrase-khoi-1".toCharArray()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("thuộc viện");

        verify(tenantRestorePort, never()).restoreHospital(anyLong(), any(), any());
    }

    @Test
    void khoiPhuc_lechLuocDo_nemLoi_khongXoa(@TempDir Path safetyDir) throws Exception {
        TenantBackupService svc = service();
        ReflectionTestUtils.setField(svc, "safetyDirProp", safetyDir.toString());
        when(tenantRestorePort.currentSchemaVersion()).thenReturn("99");
        byte[] archive = buildEncryptedArchive(2L, "31", Map.of(), Map.of(), "passphrase-khoi-1".toCharArray());

        assertThatThrownBy(() -> svc.restoreHospital(
                2L, new ByteArrayInputStream(archive), "passphrase-khoi-1".toCharArray()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("lệch phiên bản");

        verify(tenantRestorePort, never()).restoreHospital(anyLong(), any(), any());
    }

    @Test
    void khoiPhuc_saiPassphrase_nemLoi(@TempDir Path safetyDir) throws Exception {
        TenantBackupService svc = service();
        ReflectionTestUtils.setField(svc, "safetyDirProp", safetyDir.toString());
        byte[] archive = buildEncryptedArchive(2L, "31", Map.of(), Map.of(), "passphrase-dung-1".toCharArray());

        assertThatThrownBy(() -> svc.restoreHospital(
                2L, new ByteArrayInputStream(archive), "passphrase-sai-9999".toCharArray()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("passphrase");
    }
}
