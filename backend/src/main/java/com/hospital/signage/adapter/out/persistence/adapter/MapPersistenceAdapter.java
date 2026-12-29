package com.hospital.signage.adapter.out.persistence.adapter;

import com.hospital.signage.adapter.out.persistence.mapper.MapEdgeMapper;
import com.hospital.signage.adapter.out.persistence.mapper.MapFloorMapper;
import com.hospital.signage.adapter.out.persistence.mapper.MapNodeMapper;
import com.hospital.signage.adapter.out.persistence.repository.MapEdgeRepository;
import com.hospital.signage.adapter.out.persistence.repository.MapFloorRepository;
import com.hospital.signage.adapter.out.persistence.repository.MapNodeRepository;
import com.hospital.signage.application.port.out.MapDatabasePort;
import com.hospital.signage.application.port.out.FloorTrashItem;
import com.hospital.signage.domain.model.MapEdge;
import com.hospital.signage.domain.model.MapFloor;
import com.hospital.signage.domain.model.MapNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
public class MapPersistenceAdapter implements MapDatabasePort {

    private final MapFloorRepository floorRepository;
    private final MapNodeRepository nodeRepository;
    private final MapEdgeRepository edgeRepository;
    private final MapFloorMapper floorMapper;
    private final MapNodeMapper nodeMapper;
    private final MapEdgeMapper edgeMapper;

    // ── Floor ──────────────────────────────────────────────────────────────

    @Override
    public MapFloor saveFloor(MapFloor floor) {
        return floorMapper.toDomain(floorRepository.save(floorMapper.toEntity(floor)));
    }

    @Override
    public Optional<MapFloor> findFloorById(Long id) {
        return floorRepository.findById(id).map(floorMapper::toDomain);
    }

    @Override
    public Optional<MapFloor> findFloorByLocationId(Long locationId) {
        return floorRepository.findByLocationId(locationId).map(floorMapper::toDomain);
    }

    @Override
    public Optional<MapFloor> findCampusFloor(Long hospitalId) {
        return floorRepository.findByCampusTrue(hospitalId).map(floorMapper::toDomain);
    }

    @Override
    public List<MapFloor> findAllIndoorFloors(Long hospitalId) {
        return floorRepository.findByCampusFalse(hospitalId).stream().map(floorMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public List<MapFloor> findAllFloors() {
        return floorRepository.findAll().stream().map(floorMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public List<MapFloor> findFloorsByIds(List<Long> ids) {
        return floorRepository.findAllById(ids).stream().map(floorMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public void deleteFloorById(Long id) {
        floorRepository.deleteById(id);
    }

    // ── Thùng rác sơ đồ (xóa mềm) ────────────────────────────────────────────

    @Override
    public List<Long> findActiveFloorIdsByLocationIds(List<Long> locationIds) {
        if (locationIds == null || locationIds.isEmpty()) return List.of();
        return floorRepository.findActiveFloorIdsByLocationIds(locationIds);
    }

    @Override
    public void softDeleteFloorsCascade(List<Long> floorIds, Long deletedBy, UUID batch) {
        if (floorIds == null || floorIds.isEmpty()) return;
        // Thứ tự: cạnh → điểm → sơ đồ. Subquery chọn điểm theo floor_id nên không phụ thuộc
        // điểm đã bị đánh dấu xóa hay chưa; dù vậy vẫn xóa cạnh trước cho rõ ràng.
        edgeRepository.softDeleteByFloorIds(floorIds, deletedBy, batch);
        nodeRepository.softDeleteByFloorIds(floorIds, deletedBy, batch);
        floorRepository.softDeleteByIds(floorIds, deletedBy, batch);
    }

    @Override
    public void restoreFloorsByBatch(UUID batch) {
        floorRepository.restoreByBatch(batch);
        nodeRepository.restoreByBatch(batch);
        edgeRepository.restoreByBatch(batch);
    }

    @Override
    public UUID findDeleteBatchByFloorId(Long floorId) {
        return floorRepository.findDeleteBatchByFloorId(floorId);
    }

    @Override
    public long countFloorsByBatch(UUID batch) {
        return floorRepository.countByDeleteBatch(batch);
    }

    @Override
    public List<FloorTrashItem> findFloorTrash(Long hospitalId) {
        return floorRepository.findTrash(hospitalId).stream()
                .map(r -> new FloorTrashItem(r.getId(), r.getTitle(), r.getLocationName(), r.getCampus(),
                        r.getNodeCount(), r.getDeletedAt(), r.getDeletedBy()))
                .collect(Collectors.toList());
    }

    @Override
    public List<String> findFloorImageUrlsToPurge(Instant cutoff) {
        return floorRepository.findImageUrlsToPurge(cutoff);
    }

    @Override
    public int purgeFloorsDeletedBefore(Instant cutoff) {
        return floorRepository.purgeDeletedBefore(cutoff);
    }

    // ── Node ───────────────────────────────────────────────────────────────

    @Override
    public MapNode saveNode(MapNode node) {
        return nodeMapper.toDomain(nodeRepository.save(nodeMapper.toEntity(node)));
    }

    @Override
    public Optional<MapNode> findNodeById(Long id) {
        return nodeRepository.findById(id).map(nodeMapper::toDomain);
    }

    @Override
    public List<MapNode> findNodesByFloorId(Long floorId) {
        return nodeRepository.findByFloorId(floorId).stream().map(nodeMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public List<MapNode> findNodesByFloorIds(List<Long> floorIds) {
        return nodeRepository.findByFloorIdIn(floorIds).stream().map(nodeMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public Optional<MapNode> findNodeByAssetId(UUID assetId) {
        return nodeRepository.findFirstByAssetId(assetId).map(nodeMapper::toDomain);
    }

    @Override
    public Optional<MapNode> findNodeByLocationId(Long locationId) {
        return nodeRepository.findByLocationId(locationId).map(nodeMapper::toDomain);
    }

    @Override
    public void deleteNodeById(Long id) {
        nodeRepository.deleteById(id);
    }

    // ── Edge ───────────────────────────────────────────────────────────────

    @Override
    public MapEdge saveEdge(MapEdge edge) {
        return edgeMapper.toDomain(edgeRepository.save(edgeMapper.toEntity(edge)));
    }

    @Override
    public Optional<MapEdge> findEdgeById(Long id) {
        return edgeRepository.findById(id).map(edgeMapper::toDomain);
    }

    @Override
    public List<MapEdge> findEdgesByFloorId(Long floorId) {
        return edgeRepository.findByFloorId(floorId).stream().map(edgeMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public List<MapEdge> findEdgesByFloorIds(List<Long> floorIds) {
        return edgeRepository.findByFloorIds(floorIds).stream().map(edgeMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public List<MapEdge> findEdgesByNodeId(Long nodeId) {
        return edgeRepository.findByNodeIds(List.of(nodeId)).stream().map(edgeMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public void deleteEdgeById(Long id) {
        edgeRepository.deleteById(id);
    }

    @Override
    public boolean existsEdgeBetween(Long nodeAId, Long nodeBId) {
        return edgeRepository.existsBetween(nodeAId, nodeBId);
    }

    @Override
    public List<MapNode> findAllNodes(Long hospitalId) {
        return nodeRepository.findAllByHospital(hospitalId).stream().map(nodeMapper::toDomain).collect(Collectors.toList());
    }

    @Override
    public List<MapEdge> findAllEdgesByHospital(Long hospitalId) {
        return edgeRepository.findAllByHospital(hospitalId).stream().map(edgeMapper::toDomain).collect(Collectors.toList());
    }
}
