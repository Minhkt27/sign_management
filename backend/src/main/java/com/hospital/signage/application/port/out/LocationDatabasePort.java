package com.hospital.signage.application.port.out;

import com.hospital.signage.domain.model.Location;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface LocationDatabasePort {
    Location save(Location location);
    Optional<Location> findById(Long id);
    List<Location> findAll();
    List<Location> findAllByHospital(Long hospitalId);
    List<Location> findByParentId(Long parentId);
    List<Location> findByParentIdAndHospital(Long parentId, Long hospitalId);
    boolean existsByParentId(Long parentId);
    long countByParentId(Long parentId);
    boolean existsByLocationCode(String locationCode, Long hospitalId);
    void bulkUpdatePathPrefix(String oldPath, String newPath, Long hospitalId);
    void deleteById(Long id);

    /** Số bản ghi thuộc một bệnh viện — dùng để chặn xoá bệnh viện còn dữ liệu. */
    long countByHospital(Long hospitalId);

    // ── Thùng rác (xóa mềm) ──
    /** Xóa mềm một cụm vị trí (cả cây) với cùng delete_batch_id để khôi phục nguyên vẹn. */
    void softDeleteBatch(List<Long> ids, Long deletedBy, UUID batch);
    /** Khôi phục cả cụm theo batch; trả false nếu không có gì khôi phục. Ném lỗi nếu mã trùng. */
    boolean restoreBatch(UUID batch);
    List<LocationTrashItem> findTrash(Long hospitalId);
    /** 1 nếu vị trí tồn tại và đang hoạt động — để kiểm cha trước khi khôi phục con. */
    long countActiveById(Long id);
    /** parent_id của gốc cụm (NULL nếu gốc là cấp cao nhất hoặc cha nằm ngoài cụm đã hoạt động). */
    Long findBatchRootParentId(UUID batch);
    /** Xóa cứng các vị trí đã ở thùng rác quá hạn; trả số bản ghi đã xóa. */
    int purgeDeletedBefore(Instant cutoff);
}
