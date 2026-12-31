package com.hospital.signage.adapter.in.web;

import com.hospital.signage.application.port.in.TenantBackupUseCase;
import com.hospital.signage.application.port.in.TenantBackupUseCase.BackupArchive;
import com.hospital.signage.application.port.in.TenantBackupUseCase.RestoreSummary;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;

/**
 * Sao lưu/khôi phục riêng từng viện. Chỉ SUPER_ADMIN (quyền HOSPITAL_MANAGE). Passphrase nhận qua
 * body POST (không qua query) để không lọt vào log truy cập.
 */
@Tag(name = "Sao lưu theo viện")
@RestController
@RequestMapping("/api/tenant-backup")
@RequiredArgsConstructor
public class TenantBackupController {

    private final TenantBackupUseCase tenantBackupUseCase;

    @Operation(summary = "Xuất gói sao lưu đã mã hóa cho một viện (SUPER_ADMIN)")
    @PreAuthorize("hasAuthority('HOSPITAL_MANAGE')")
    @PostMapping("/{hospitalId}/export")
    public ResponseEntity<StreamingResponseBody> export(
            @PathVariable long hospitalId,
            @Valid @RequestBody ExportRequest request) {

        BackupArchive archive = tenantBackupUseCase.exportHospital(
                hospitalId, request.passphrase().toCharArray());

        StreamingResponseBody body = outputStream -> {
            try (InputStream in = Files.newInputStream(archive.file())) {
                in.transferTo(outputStream);
            } finally {
                Files.deleteIfExists(archive.file());
            }
        };

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"" + archive.filename() + "\"")
                .body(body);
    }

    @Operation(summary = "Khôi phục TẠI CHỖ một viện từ gói sao lưu (SUPER_ADMIN) — GHI ĐÈ dữ liệu viện")
    @PreAuthorize("hasAuthority('HOSPITAL_MANAGE')")
    @PostMapping(value = "/{hospitalId}/restore", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<RestoreSummary> restore(
            @PathVariable long hospitalId,
            @RequestParam("file") MultipartFile file,
            @RequestParam("passphrase") @Size(min = 10, max = 256) String passphrase) {

        if (file.isEmpty()) {
            throw new IllegalArgumentException("Chưa chọn tệp gói sao lưu.");
        }
        try (InputStream in = file.getInputStream()) {
            RestoreSummary summary = tenantBackupUseCase.restoreHospital(
                    hospitalId, in, passphrase.toCharArray());
            return ResponseEntity.ok(summary);
        } catch (IOException e) {
            throw new UncheckedIOException("Không đọc được tệp gói sao lưu tải lên", e);
        }
    }

    public record ExportRequest(
            @NotBlank @Size(min = 10, max = 256) String passphrase
    ) {}
}
