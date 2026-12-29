package com.hospital.signage.application.port.out;

import com.hospital.signage.domain.enums.AssetStatus;
import com.hospital.signage.domain.model.Asset;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AssetDatabasePort {
    Asset save(Asset asset);
    Optional<Asset> findById(UUID id);
    List<Asset> findByAssetCode(String assetCode, Long hospitalId);
    List<Asset> findAll();
    List<Asset> findAllByHospital(Long hospitalId);
    Page<Asset> findAll(Pageable pageable);
    Page<Asset> search(String search, Long hospitalId, Pageable pageable);
    Page<Asset> searchAndFilter(String search, AssetStatus status, Long locationId, Long signTypeId, Long hospitalId, Pageable pageable);
    Page<Asset> findByLocationId(Long locationId, Pageable pageable);
    Page<Asset> findByLocationIdAndHospital(Long locationId, Long hospitalId, Pageable pageable);
    Page<Asset> findBySignTypeId(Long signTypeId, Pageable pageable);
    boolean existsByLocationId(Long locationId);
    long countByLocationId(Long locationId);
    boolean existsBySignTypeId(Long signTypeId);
    void deleteById(UUID id);

    /** Số bản ghi thuộc một bệnh viện — dùng để chặn xoá bệnh viện còn dữ liệu. */
    long countByHospital(Long hospitalId);

    // ── Thùng rác (xóa mềm) ──
    /** Đánh dấu xóa mềm; biển biến mất khỏi mọi màn hình thường nhưng vẫn khôi phục được. */
    void softDelete(UUID id, Long deletedBy);
    /** Khôi phục; trả false nếu không có gì để khôi phục. Ném lỗi ràng buộc nếu mã bị trùng. */
    boolean restore(UUID id);
    List<AssetTrashItem> findTrash(Long hospitalId);
    /** URL ảnh của các biển sắp bị dọn vĩnh viễn — để xóa khỏi MinIO trước khi xóa bản ghi. */
    List<String> findImageUrlsToPurge(Instant cutoff);
    /** Xóa cứng các biển đã ở thùng rác quá hạn; trả số bản ghi đã xóa. */
    int purgeDeletedBefore(Instant cutoff);
}
