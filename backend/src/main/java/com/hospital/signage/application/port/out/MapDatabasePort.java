package com.hospital.signage.application.port.out;

import com.hospital.signage.domain.model.MapEdge;
import com.hospital.signage.domain.model.MapFloor;
import com.hospital.signage.domain.model.MapNode;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface MapDatabasePort {

    // Floor
    MapFloor saveFloor(MapFloor floor);
    Optional<MapFloor> findFloorById(Long id);
    Optional<MapFloor> findFloorByLocationId(Long locationId);
    Optional<MapFloor> findCampusFloor(Long hospitalId);
    List<MapFloor> findAllIndoorFloors(Long hospitalId);
    List<MapFloor> findAllFloors();
    List<MapFloor> findFloorsByIds(List<Long> ids);
    void deleteFloorById(Long id);

    // ── Thùng rác sơ đồ (xóa mềm) — xóa sơ đồ cascade sang nodes/edges cùng delete_batch_id ──
    /** Id các sơ đồ ĐANG hoạt động gắn với cây vị trí — để cascade khi xóa cây vị trí. */
    List<Long> findActiveFloorIdsByLocationIds(List<Long> locationIds);
    /** Xóa mềm các sơ đồ (kèm nodes/edges) cùng một delete_batch_id. */
    void softDeleteFloorsCascade(List<Long> floorIds, Long deletedBy, UUID batch);
    /** Khôi phục các sơ đồ (kèm nodes/edges) theo batch. Ném lỗi ràng buộc nếu trùng vị trí/campus. */
    void restoreFloorsByBatch(UUID batch);
    /** batch của một sơ đồ đã xóa; null nếu không tìm thấy trong thùng rác. */
    UUID findDeleteBatchByFloorId(Long floorId);
    /** Số sơ đồ đã xóa thuộc một cụm (vị trí) — để hiển thị trong thùng rác. */
    long countFloorsByBatch(UUID batch);
    /** Sơ đồ xóa LẺ trong thùng rác của một viện (không gồm sơ đồ xóa kèm cây vị trí). */
    List<FloorTrashItem> findFloorTrash(Long hospitalId);
    /** URL ảnh các sơ đồ sắp bị dọn vĩnh viễn — để xóa khỏi MinIO trước khi xóa bản ghi. */
    List<String> findFloorImageUrlsToPurge(Instant cutoff);
    /** Xóa cứng các sơ đồ quá hạn (DB cascade nodes/edges); trả số bản ghi đã xóa. */
    int purgeFloorsDeletedBefore(Instant cutoff);

    // Node
    MapNode saveNode(MapNode node);
    Optional<MapNode> findNodeById(Long id);
    List<MapNode> findNodesByFloorId(Long floorId);
    List<MapNode> findNodesByFloorIds(List<Long> floorIds);
    Optional<MapNode> findNodeByAssetId(UUID assetId);
    Optional<MapNode> findNodeByLocationId(Long locationId);
    void deleteNodeById(Long id);

    // Edge
    MapEdge saveEdge(MapEdge edge);
    Optional<MapEdge> findEdgeById(Long id);
    List<MapEdge> findEdgesByFloorId(Long floorId);
    List<MapEdge> findEdgesByFloorIds(List<Long> floorIds);
    List<MapEdge> findEdgesByNodeId(Long nodeId);
    void deleteEdgeById(Long id);
    boolean existsEdgeBetween(Long nodeAId, Long nodeBId);

    // Wayfinding
    List<MapNode> findAllNodes(Long hospitalId);
    List<MapEdge> findAllEdgesByHospital(Long hospitalId);
}
