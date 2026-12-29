package com.hospital.signage.adapter.out.persistence.repository;

import com.hospital.signage.adapter.out.persistence.entity.LocationEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface LocationRepository extends JpaRepository<LocationEntity, Long> {
    List<LocationEntity> findByParentId(Long parentId);
    boolean existsByParentId(Long parentId);
    boolean existsByLocationCodeAndHospitalId(String locationCode, Long hospitalId);

    @Query("SELECT l FROM LocationEntity l WHERE (:hospitalId IS NULL OR l.hospitalId = :hospitalId)")
    List<LocationEntity> findAllByHospital(@Param("hospitalId") Long hospitalId);

    @Query("SELECT l FROM LocationEntity l WHERE l.parent.id = :parentId AND (:hospitalId IS NULL OR l.hospitalId = :hospitalId)")
    List<LocationEntity> findByParentIdAndHospital(@Param("parentId") Long parentId, @Param("hospitalId") Long hospitalId);

    /**
     * Đổi tiền tố path cho toàn bộ nhánh con sau khi mã vị trí cha thay đổi.
     *
     * <p>Bắt buộc lọc theo hospitalId: mã vị trí chỉ duy nhất TRONG một bệnh viện (xem V20),
     * nên hai viện hoàn toàn có thể cùng có "TOA_A" và cùng path "TOA_A". Thiếu điều kiện này,
     * admin viện A đổi mã của mình sẽ ghi đè path các vị trí con của viện B — dữ liệu viện B
     * hỏng mà không ai biết. RLS cũng chặn được, nhưng RLS bị bỏ qua khi ứng dụng chạy bằng
     * tài khoản superuser nên tầng truy vấn phải tự lọc.
     */
    @Modifying(clearAutomatically = true)
    @Query("UPDATE LocationEntity l SET l.path = CONCAT(:newPath, SUBSTRING(l.path, LENGTH(:oldPath) + 1)) "
            + "WHERE l.path LIKE CONCAT(:oldPath, '.%') AND l.hospitalId = :hospitalId")
    void bulkUpdatePathPrefix(@Param("oldPath") String oldPath, @Param("newPath") String newPath,
            @Param("hospitalId") Long hospitalId);

    long countByHospitalId(Long hospitalId);
    long countByParentId(Long parentId);

    // ── Thùng rác (xóa mềm) ── native, cố ý bỏ qua @SQLRestriction để thao tác trên bản đã xóa.

    /** Xóa mềm một cụm vị trí (cả cây) với cùng một delete_batch_id để khôi phục nguyên vẹn. */
    @Modifying
    @Query(value = "UPDATE locations SET deleted_at = now(), deleted_by = :by, delete_batch_id = :batch " +
                   "WHERE id IN (:ids) AND deleted_at IS NULL", nativeQuery = true)
    int softDeleteBatch(@Param("ids") List<Long> ids, @Param("by") Long by, @Param("batch") java.util.UUID batch);

    @Modifying
    @Query(value = "UPDATE locations SET deleted_at = NULL, deleted_by = NULL, delete_batch_id = NULL " +
                   "WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL", nativeQuery = true)
    int restoreBatch(@Param("batch") java.util.UUID batch);

    @Query(value = "SELECT id AS id, location_code AS code, name AS name, parent_id AS parentId, " +
                   "deleted_at AS deletedAt, deleted_by AS deletedBy, delete_batch_id AS batchId " +
                   "FROM locations WHERE deleted_at IS NOT NULL AND (:hospitalId IS NULL OR hospital_id = :hospitalId) " +
                   "ORDER BY deleted_at DESC", nativeQuery = true)
    List<LocationTrashRow> findTrash(@Param("hospitalId") Long hospitalId);

    /** 1 nếu vị trí tồn tại và đang hoạt động (dùng để kiểm cha trước khi khôi phục). */
    @Query(value = "SELECT COUNT(*) FROM locations WHERE id = :id AND deleted_at IS NULL", nativeQuery = true)
    long countActiveById(@Param("id") Long id);

    /**
     * parent_id của gốc một batch — gốc là vị trí trong batch mà CHA KHÔNG nằm trong batch.
     * Trả NULL nếu gốc là vị trí cấp cao nhất (không có cha), hoặc nếu cha nằm ngoài batch thì
     * trả id cha đó (để service kiểm tra cha có đang hoạt động không trước khi khôi phục).
     */
    @Query(value = "SELECT parent_id FROM locations WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL " +
                   "AND (parent_id IS NULL OR parent_id NOT IN " +
                   "(SELECT id FROM locations WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL)) " +
                   "LIMIT 1", nativeQuery = true)
    Long findBatchRootParentId(@Param("batch") java.util.UUID batch);

    @Modifying
    @Query(value = "DELETE FROM locations WHERE deleted_at IS NOT NULL AND deleted_at < :cutoff", nativeQuery = true)
    int purgeDeletedBefore(@Param("cutoff") java.time.Instant cutoff);
}
