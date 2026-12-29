package com.hospital.signage.adapter.out.persistence.repository;

import com.hospital.signage.adapter.out.persistence.entity.AssetEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;
import java.util.UUID;

@Repository
public interface AssetRepository extends JpaRepository<AssetEntity, UUID> {

    @Override
    @EntityGraph(attributePaths = {"location"})
    Optional<AssetEntity> findById(UUID id);

    @Override
    @EntityGraph(attributePaths = {"location"})
    Page<AssetEntity> findAll(Pageable pageable);

    @Query("SELECT a FROM AssetEntity a LEFT JOIN FETCH a.location WHERE a.assetCode = :assetCode AND (:hospitalId IS NULL OR a.hospitalId = :hospitalId)")
    java.util.List<AssetEntity> findByAssetCodeWithHospital(@Param("assetCode") String assetCode, @Param("hospitalId") Long hospitalId);

    @EntityGraph(attributePaths = {"location"})
    Page<AssetEntity> findByLocationId(Long locationId, Pageable pageable);

    @EntityGraph(attributePaths = {"location"})
    Page<AssetEntity> findBySignTypeId(Long signTypeId, Pageable pageable);

    @EntityGraph(attributePaths = {"location"})
    Page<AssetEntity> findByLocationIdAndHospitalId(Long locationId, Long hospitalId, Pageable pageable);

    @EntityGraph(attributePaths = {"location"})
    Page<AssetEntity> findByHospitalId(Long hospitalId, Pageable pageable);

    boolean existsByLocationId(Long locationId);
    boolean existsBySignTypeId(Long signTypeId);

    // deleted_at IS NULL: native query KHÔNG chịu @SQLRestriction của entity nên phải tự lọc
    // bản đã xóa mềm, nếu không biển trong thùng rác vẫn hiện ở danh sách/tìm kiếm.
    @Query(value = "SELECT * FROM assets WHERE deleted_at IS NULL AND (:hospitalId IS NULL OR hospital_id = :hospitalId) AND (" +
                   "f_unaccent(asset_code) ILIKE f_unaccent(CONCAT('%', :search, '%')) " +
                   "OR f_unaccent(COALESCE(name, '')) ILIKE f_unaccent(CONCAT('%', :search, '%'))) " +
                   "ORDER BY created_at DESC",
           countQuery = "SELECT COUNT(*) FROM assets WHERE deleted_at IS NULL AND (:hospitalId IS NULL OR hospital_id = :hospitalId) AND (" +
                        "f_unaccent(asset_code) ILIKE f_unaccent(CONCAT('%', :search, '%')) " +
                        "OR f_unaccent(COALESCE(name, '')) ILIKE f_unaccent(CONCAT('%', :search, '%')))",
           nativeQuery = true)
    Page<AssetEntity> search(@Param("search") String search, @Param("hospitalId") Long hospitalId, Pageable pageable);

    @Query(value = "SELECT * FROM assets WHERE deleted_at IS NULL AND " +
                   "(:hospitalId IS NULL OR hospital_id = :hospitalId) AND " +
                   "(f_unaccent(asset_code) ILIKE f_unaccent(CONCAT('%', :search, '%')) " +
                   "OR f_unaccent(COALESCE(name, '')) ILIKE f_unaccent(CONCAT('%', :search, '%'))) " +
                   "AND (:status IS NULL OR status = :status) " +
                   "AND (:locationId IS NULL OR location_id = :locationId) " +
                   "AND (:signTypeId IS NULL OR sign_type_id = :signTypeId) " +
                   "ORDER BY created_at DESC",
           countQuery = "SELECT COUNT(*) FROM assets WHERE deleted_at IS NULL AND " +
                   "(:hospitalId IS NULL OR hospital_id = :hospitalId) AND " +
                   "(f_unaccent(asset_code) ILIKE f_unaccent(CONCAT('%', :search, '%')) " +
                   "OR f_unaccent(COALESCE(name, '')) ILIKE f_unaccent(CONCAT('%', :search, '%'))) " +
                   "AND (:status IS NULL OR status = :status) " +
                   "AND (:locationId IS NULL OR location_id = :locationId) " +
                   "AND (:signTypeId IS NULL OR sign_type_id = :signTypeId)",
           nativeQuery = true)
    Page<AssetEntity> searchAndFilter(@Param("search") String search, @Param("status") String status,
            @Param("locationId") Long locationId, @Param("signTypeId") Long signTypeId,
            @Param("hospitalId") Long hospitalId, Pageable pageable);

    long countByHospitalId(Long hospitalId);
    long countByLocationId(Long locationId);

    // ── Thùng rác (xóa mềm) ── các query dưới cố ý KHÔNG lọc @SQLRestriction (native) để thao
    // tác được trên bản đã xóa. RLS vẫn áp theo app.hospital_id như mọi kết nối khác.

    @org.springframework.data.jpa.repository.Modifying
    @Query(value = "UPDATE assets SET deleted_at = now(), deleted_by = :by WHERE id = :id AND deleted_at IS NULL", nativeQuery = true)
    int softDelete(@Param("id") UUID id, @Param("by") Long by);

    // Chỉ khôi phục biển xóa LẺ (delete_batch_id IS NULL). Biển xóa theo cây vị trí thuộc một
    // cụm và chỉ được khôi phục cùng cụm đó (restoreByBatch) để không treo ở vị trí còn trong rác.
    @org.springframework.data.jpa.repository.Modifying
    @Query(value = "UPDATE assets SET deleted_at = NULL, deleted_by = NULL WHERE id = :id AND deleted_at IS NOT NULL AND delete_batch_id IS NULL", nativeQuery = true)
    int restore(@Param("id") UUID id);

    // ── Cascade theo cây vị trí: xóa/khôi phục biển cùng delete_batch_id của cụm vị trí ──
    @org.springframework.data.jpa.repository.Modifying
    @Query(value = "UPDATE assets SET deleted_at = now(), deleted_by = :by, delete_batch_id = :batch " +
                   "WHERE location_id IN (:locationIds) AND deleted_at IS NULL", nativeQuery = true)
    int softDeleteByLocationIds(@Param("locationIds") java.util.List<Long> locationIds,
                                @Param("by") Long by, @Param("batch") UUID batch);

    @org.springframework.data.jpa.repository.Modifying
    @Query(value = "UPDATE assets SET deleted_at = NULL, deleted_by = NULL, delete_batch_id = NULL WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL", nativeQuery = true)
    int restoreByBatch(@Param("batch") UUID batch);

    @Query(value = "SELECT COUNT(*) FROM assets WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL", nativeQuery = true)
    long countByDeleteBatch(@Param("batch") UUID batch);

    // Chỉ liệt kê biển xóa LẺ; biển cascade theo cây hiện gộp trong mục cụm vị trí.
    @Query(value = "SELECT id AS id, asset_code AS code, name AS name, deleted_at AS deletedAt, deleted_by AS deletedBy " +
                   "FROM assets WHERE deleted_at IS NOT NULL AND delete_batch_id IS NULL AND (:hospitalId IS NULL OR hospital_id = :hospitalId) " +
                   "ORDER BY deleted_at DESC", nativeQuery = true)
    java.util.List<AssetTrashRow> findTrash(@Param("hospitalId") Long hospitalId);

    @Query(value = "SELECT image_url FROM assets WHERE deleted_at IS NOT NULL AND deleted_at < :cutoff AND image_url IS NOT NULL AND image_url <> ''", nativeQuery = true)
    java.util.List<String> findImageUrlsToPurge(@Param("cutoff") java.time.Instant cutoff);

    @org.springframework.data.jpa.repository.Modifying
    @Query(value = "DELETE FROM assets WHERE deleted_at IS NOT NULL AND deleted_at < :cutoff", nativeQuery = true)
    int purgeDeletedBefore(@Param("cutoff") java.time.Instant cutoff);
}
