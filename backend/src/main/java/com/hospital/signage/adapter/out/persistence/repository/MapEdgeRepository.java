package com.hospital.signage.adapter.out.persistence.repository;

import com.hospital.signage.adapter.out.persistence.entity.MapEdgeEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface MapEdgeRepository extends JpaRepository<MapEdgeEntity, Long> {

    @Query("SELECT e FROM MapEdgeEntity e WHERE e.nodeFromId IN :nodeIds OR e.nodeToId IN :nodeIds")
    List<MapEdgeEntity> findByNodeIds(@Param("nodeIds") List<Long> nodeIds);

    @Query("SELECT e FROM MapEdgeEntity e WHERE e.nodeFromId IN (SELECT n.id FROM MapNodeEntity n WHERE n.floorId = :floorId) OR e.nodeToId IN (SELECT n.id FROM MapNodeEntity n WHERE n.floorId = :floorId)")
    List<MapEdgeEntity> findByFloorId(@Param("floorId") Long floorId);

    @Query("SELECT e FROM MapEdgeEntity e WHERE e.nodeFromId IN (SELECT n.id FROM MapNodeEntity n WHERE n.floorId IN :floorIds) OR e.nodeToId IN (SELECT n.id FROM MapNodeEntity n WHERE n.floorId IN :floorIds)")
    List<MapEdgeEntity> findByFloorIds(@Param("floorIds") List<Long> floorIds);

    @Query("SELECT COUNT(e) > 0 FROM MapEdgeEntity e WHERE (e.nodeFromId = :a AND e.nodeToId = :b) OR (e.nodeFromId = :b AND e.nodeToId = :a)")
    boolean existsBetween(@Param("a") Long nodeA, @Param("b") Long nodeB);

    @Query("SELECT e FROM MapEdgeEntity e WHERE (:hospitalId IS NULL OR e.nodeFromId IN " +
           "(SELECT n.id FROM MapNodeEntity n WHERE n.floorId IN (SELECT f.id FROM MapFloorEntity f WHERE f.hospitalId = :hospitalId)))")
    List<MapEdgeEntity> findAllByHospital(@Param("hospitalId") Long hospitalId);

    // ── Thùng rác (xóa mềm) ── cascade theo sơ đồ. Subquery native chọn node theo floor_id bất kể
    // deleted_at nên vẫn bắt được cạnh dù node đã bị xóa mềm trước đó trong cùng đợt cascade.
    @Modifying
    @Query(value = "UPDATE map_edges SET deleted_at = now(), deleted_by = :by, delete_batch_id = :batch " +
                   "WHERE deleted_at IS NULL AND (" +
                   "node_from_id IN (SELECT id FROM map_nodes WHERE floor_id IN (:floorIds)) " +
                   "OR node_to_id IN (SELECT id FROM map_nodes WHERE floor_id IN (:floorIds)))", nativeQuery = true)
    int softDeleteByFloorIds(@Param("floorIds") List<Long> floorIds, @Param("by") Long by, @Param("batch") UUID batch);

    @Modifying
    @Query(value = "UPDATE map_edges SET deleted_at = NULL, deleted_by = NULL, delete_batch_id = NULL " +
                   "WHERE delete_batch_id = :batch AND deleted_at IS NOT NULL", nativeQuery = true)
    int restoreByBatch(@Param("batch") UUID batch);
}
