package com.hospital.signage.adapter.in.web;

import com.hospital.signage.application.port.in.AssetUseCase;
import com.hospital.signage.application.port.in.LocationUseCase;
import com.hospital.signage.application.port.in.MapUseCase;
import com.hospital.signage.application.port.in.TrashUseCase;
import com.hospital.signage.infrastructure.security.SecurityUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/**
 * Thùng rác: liệt kê và khôi phục biển báo / vị trí đã xóa mềm. Việc dọn vĩnh viễn do
 * {@code SoftDeletePurgeJob} tự động làm theo hạn — không có endpoint xóa vĩnh viễn thủ công.
 */
@Tag(name = "Trash", description = "Thùng rác — khôi phục dữ liệu đã xóa")
@RestController
@RequestMapping("/api/trash")
@RequiredArgsConstructor
public class TrashController {

    private final TrashUseCase trashUseCase;
    private final AssetUseCase assetUseCase;
    private final LocationUseCase locationUseCase;
    private final MapUseCase mapUseCase;

    @Operation(summary = "Danh sách mục trong thùng rác của viện")
    @PreAuthorize("hasAnyAuthority('ASSET_MANAGE','MAP_MANAGE')")
    @GetMapping
    public ResponseEntity<TrashUseCase.TrashContents> getTrash(
            @RequestParam(required = false) Long hospitalId) {
        // Admin thường: resolveAdminHospitalId bỏ qua tham số, luôn ép viện của chính họ.
        // SUPER_ADMIN: dùng viện đang chọn (null = xem tất cả viện).
        return ResponseEntity.ok(trashUseCase.getTrash(SecurityUtils.resolveAdminHospitalId(hospitalId)));
    }

    @Operation(summary = "Khôi phục một biển báo từ thùng rác")
    @PreAuthorize("hasAuthority('ASSET_MANAGE')")
    @PostMapping("/assets/{id}/restore")
    public ResponseEntity<Void> restoreAsset(@PathVariable UUID id) {
        assetUseCase.restoreAsset(id, SecurityUtils.getCurrentHospitalId());
        return ResponseEntity.ok().build();
    }

    @Operation(summary = "Khôi phục nguyên một cụm vị trí (cả cây) từ thùng rác")
    @PreAuthorize("hasAuthority('MAP_MANAGE')")
    @PostMapping("/locations/{batchId}/restore")
    public ResponseEntity<Void> restoreLocation(@PathVariable UUID batchId) {
        locationUseCase.restoreLocationBatch(batchId, SecurityUtils.getCurrentHospitalId());
        return ResponseEntity.ok().build();
    }

    @Operation(summary = "Khôi phục một sơ đồ tầng (kèm điểm/đường đi) từ thùng rác")
    @PreAuthorize("hasAuthority('MAP_MANAGE')")
    @PostMapping("/floors/{id}/restore")
    public ResponseEntity<Void> restoreFloor(@PathVariable Long id) {
        mapUseCase.restoreFloor(id, SecurityUtils.getCurrentHospitalId());
        return ResponseEntity.ok().build();
    }
}
