package com.hospital.signage.adapter.out.persistence.repository;

import com.hospital.signage.adapter.out.persistence.entity.MapNodeEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MapNodeRepository extends JpaRepository<MapNodeEntity, Long> {
    List<MapNodeEntity> findByFloorId(Long floorId);
    List<MapNodeEntity> findByFloorIdIn(List<Long> floorIds);
    Optional<MapNodeEntity> findFirstByAssetId(UUID assetId);
    Optional<MapNodeEntity> findByLocationId(Long locationId);

    @Query("SELECT n FROM MapNodeEntity n WHERE (:hospitalId IS NULL OR n.floorId IN (SELECT f.id FROM MapFloorEntity f WHERE f.hospitalId = :hospitalId))")
    List<MapNodeEntity> findAllByHospital(@Param("hospitalId") Long hospitalId);

    // ── Thùng rác (xóa mềm) ── cascade theo sơ đồ, native để thao tác trên bản đã xóa.
    @Modifying
    @Query(value = "UPDATE map_nodes SET deleted_at = now(), deleted_by = :by, delete_batch_id = :batch " +
                   "WHERE floor_id IN (:floorIds) AND deleted_at IS NULL", nativeQuery = true)
    int softDeleteByFloorIds(@Param("floorIds") List<Long> floorIds, @Param("by") Long by, @Param("batch") UUID batch);

    @Modifying
    @Query(value = "UPDATE map_nodes SET deleted_at = NULL, deleted_by = NULL, delete_batch_id = NULL " +
                   "WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL", nativeQuery = true)
    int restoreByBatch(@Param("batch") UUID batch);
}
