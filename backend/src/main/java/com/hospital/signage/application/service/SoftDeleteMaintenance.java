package com.hospital.signage.application.service;

import com.hospital.signage.application.port.out.AssetDatabasePort;
import com.hospital.signage.application.port.out.FileStoragePort;
import com.hospital.signage.application.port.out.LocationDatabasePort;
import com.hospital.signage.application.port.out.MapDatabasePort;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Dọn vĩnh viễn các bản đã xóa mềm quá hạn. Tách khỏi {@link SoftDeletePurgeJob} (scheduler)
 * vì hai lý do:
 *
 * <ul>
 *   <li>Ngữ cảnh RLS ({@code app.hospital_id}) được nạp lúc lấy kết nối, nên phải đặt
 *       {@code runAsSystem} TRƯỚC khi transaction mở kết nối. Scheduler bọc runAsSystem rồi mới
 *       gọi method {@code @Transactional} của bean này — nếu gộp chung một bean thì
 *       self-invocation không kích hoạt proxy transaction.</li>
 *   <li>Dọn phải bỏ qua RLS để quét mọi viện — chỉ job nền tin cậy mới được chạy như vậy.</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SoftDeleteMaintenance {

    private final AssetDatabasePort assetDatabasePort;
    private final LocationDatabasePort locationDatabasePort;
    private final MapDatabasePort mapDatabasePort;
    private final FileStoragePort fileStoragePort;

    /** Kết quả một lượt dọn, để scheduler ghi log. */
    public record PurgeResult(int assets, int floors, int locations) {
        boolean isEmpty() {
            return assets == 0 && floors == 0 && locations == 0;
        }
    }

    /**
     * Xóa cứng mọi asset/location đã nằm thùng rác trước {@code cutoff}.
     *
     * <p>Thứ tự có chủ đích:
     * <ol>
     *   <li>Lấy URL ảnh của các asset/sơ đồ sắp dọn, rồi xóa ảnh khỏi MinIO <em>trước</em> khi xóa
     *       bản ghi. Nếu xóa bản ghi lỗi và transaction rollback, ảnh đã mất nhưng bản ghi vẫn
     *       còn → lượt sau quét lại và thử lại (xóa MinIO vốn idempotent). Tránh để ảnh mồ côi
     *       (bản ghi mất nhưng ảnh còn kẹt trong MinIO mãi mãi).</li>
     *   <li>Xóa asset và sơ đồ tầng TRƯỚC location, vì {@code assets.location_id} và
     *       {@code map_floors.location_id} đều tham chiếu {@code locations}. Xóa sơ đồ tầng kéo
     *       theo điểm/đường đi của nó (DB ON DELETE CASCADE).</li>
     * </ol>
     */
    @Transactional
    public PurgeResult purgeExpired(Instant cutoff) {
        List<String> assetImages = assetDatabasePort.findImageUrlsToPurge(cutoff);
        assetImages.forEach(this::deleteImageQuietly);
        List<String> floorImages = mapDatabasePort.findFloorImageUrlsToPurge(cutoff);
        floorImages.forEach(this::deleteImageQuietly);

        int assets = assetDatabasePort.purgeDeletedBefore(cutoff);
        int floors = mapDatabasePort.purgeFloorsDeletedBefore(cutoff);
        int locations = locationDatabasePort.purgeDeletedBefore(cutoff);
        return new PurgeResult(assets, floors, locations);
    }

    private void deleteImageQuietly(String imageUrl) {
        if (imageUrl == null || imageUrl.isBlank()) return;
        int lastSlash = imageUrl.lastIndexOf('/');
        String objectName = lastSlash >= 0 ? imageUrl.substring(lastSlash + 1) : imageUrl;
        try {
            fileStoragePort.delete(objectName);
        } catch (Exception e) {
            log.warn("Could not delete image '{}' from MinIO during purge: {}", objectName, e.getMessage());
        }
    }
}
