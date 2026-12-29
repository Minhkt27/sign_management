package com.hospital.signage.adapter.out.persistence.repository;

import com.hospital.signage.adapter.out.persistence.entity.MapFloorEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MapFloorRepository extends JpaRepository<MapFloorEntity, Long> {
    Optional<MapFloorEntity> findByLocationId(Long locationId);

    @Query("SELECT f FROM MapFloorEntity f WHERE f.campus = true AND (:hospitalId IS NULL OR f.hospitalId = :hospitalId)")
    Optional<MapFloorEntity> findByCampusTrue(@Param("hospitalId") Long hospitalId);

    @Query("SELECT f FROM MapFloorEntity f WHERE f.campus = false AND (:hospitalId IS NULL OR f.hospitalId = :hospitalId)")
    List<MapFloorEntity> findByCampusFalse(@Param("hospitalId") Long hospitalId);

    // ── Thùng rác (xóa mềm) ── native, cố ý bỏ qua @SQLRestriction để thao tác trên bản đã xóa.
    // Xóa một sơ đồ sẽ cascade sang nodes/edges cùng delete_batch_id (xem MapNode/MapEdgeRepository).

    @Modifying
    @Query(value = "UPDATE map_floors SET deleted_at = now(), deleted_by = :by, delete_batch_id = :batch " +
                   "WHERE id = :id AND deleted_at IS NULL", nativeQuery = true)
    int softDelete(@Param("id") Long id, @Param("by") Long by, @Param("batch") UUID batch);

    /** Id các sơ đồ ĐANG hoạt động gắn với cây vị trí — để cascade khi xóa cây vị trí. */
    @Query(value = "SELECT id FROM map_floors WHERE location_id IN (:locationIds) AND deleted_at IS NULL", nativeQuery = true)
    List<Long> findActiveFloorIdsByLocationIds(@Param("locationIds") List<Long> locationIds);

    @Modifying
    @Query(value = "UPDATE map_floors SET deleted_at = now(), deleted_by = :by, delete_batch_id = :batch " +
                   "WHERE id IN (:floorIds) AND deleted_at IS NULL", nativeQuery = true)
    int softDeleteByIds(@Param("floorIds") List<Long> floorIds, @Param("by") Long by, @Param("batch") UUID batch);

    @Modifying
    @Query(value = "UPDATE map_floors SET deleted_at = NULL, deleted_by = NULL, delete_batch_id = NULL " +
                   "WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL", nativeQuery = true)
    int restoreByBatch(@Param("batch") UUID batch);

    @Query(value = "SELECT COUNT(*) FROM map_floors WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL", nativeQuery = true)
    long countByDeleteBatch(@Param("batch") UUID batch);

    @Query(value = "SELECT delete_batch_id FROM map_floors WHERE id = :floorId AND deleted_at IS NOT NULL", nativeQuery = true)
    UUID findDeleteBatchByFloorId(@Param("floorId") Long floorId);

    // Chỉ liệt kê sơ đồ xóa LẺ: batch của sơ đồ KHÔNG trùng batch của cụm vị trí nào (sơ đồ xóa
    // kèm cây vị trí được gộp trong mục vị trí). nodeCount đếm theo cùng batch với sơ đồ.
    @Query(value = "SELECT f.id AS id, f.title AS title, l.name AS locationName, f.is_campus AS campus, " +
                   "(SELECT COUNT(*) FROM map_nodes n WHERE n.delete_batch_id = f.delete_batch_id) AS nodeCount, " +
                   "f.deleted_at AS deletedAt, f.deleted_by AS deletedBy " +
                   "FROM map_floors f LEFT JOIN locations l ON l.id = f.location_id " +
                   "WHERE f.deleted_at IS NOT NULL AND (:hospitalId IS NULL OR f.hospital_id = :hospitalId) " +
                   "AND NOT EXISTS (SELECT 1 FROM locations lb WHERE lb.delete_batch_id = f.delete_batch_id) " +
                   "ORDER BY f.deleted_at DESC", nativeQuery = true)
    List<FloorTrashRow> findTrash(@Param("hospitalId") Long hospitalId);

    @Query(value = "SELECT image_url FROM map_floors WHERE deleted_at IS NOT NULL AND deleted_at < :cutoff " +
                   "AND image_url IS NOT NULL AND image_url <> ''", nativeQuery = true)
    List<String> findImageUrlsToPurge(@Param("cutoff") Instant cutoff);

    // Xóa hẳn sơ đồ: FK map_nodes.floor_id ON DELETE CASCADE kéo theo nodes, rồi map_edges
    // ON DELETE CASCADE theo nodes — nên không cần xóa nodes/edges thủ công ở đây.
    @Modifying
    @Query(value = "DELETE FROM map_floors WHERE deleted_at IS NOT NULL AND deleted_at < :cutoff", nativeQuery = true)
    int purgeDeletedBefore(@Param("cutoff") Instant cutoff);
}
