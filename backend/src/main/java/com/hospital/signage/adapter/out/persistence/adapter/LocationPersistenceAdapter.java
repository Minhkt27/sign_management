package com.hospital.signage.adapter.out.persistence.adapter;

import com.hospital.signage.adapter.out.persistence.entity.LocationEntity;
import com.hospital.signage.adapter.out.persistence.mapper.LocationMapper;
import com.hospital.signage.adapter.out.persistence.repository.LocationRepository;
import com.hospital.signage.application.port.out.LocationDatabasePort;
import com.hospital.signage.domain.model.Location;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
public class LocationPersistenceAdapter implements LocationDatabasePort {

    private final LocationRepository repository;
    private final LocationMapper mapper;

    @Override
    public Location save(Location location) {
        LocationEntity entity = mapper.toEntity(location);
        LocationEntity saved = repository.save(entity);
        return mapper.toDomain(saved);
    }

    @Override
    public Optional<Location> findById(Long id) {
        return repository.findById(id).map(mapper::toDomain);
    }

    @Override
    public List<Location> findAll() {
        return repository.findAll().stream()
                .map(mapper::toDomain)
                .collect(Collectors.toList());
    }

    @Override
    public List<Location> findAllByHospital(Long hospitalId) {
        return repository.findAllByHospital(hospitalId).stream()
                .map(mapper::toDomain)
                .collect(Collectors.toList());
    }

    @Override
    public List<Location> findByParentId(Long parentId) {
        return repository.findByParentId(parentId).stream()
                .map(mapper::toDomain)
                .collect(Collectors.toList());
    }

    @Override
    public List<Location> findByParentIdAndHospital(Long parentId, Long hospitalId) {
        return repository.findByParentIdAndHospital(parentId, hospitalId).stream()
                .map(mapper::toDomain)
                .collect(Collectors.toList());
    }

    @Override
    public boolean existsByParentId(Long parentId) {
        return repository.existsByParentId(parentId);
    }

    @Override
    public long countByParentId(Long parentId) {
        return repository.countByParentId(parentId);
    }

    @Override
    public boolean existsByLocationCode(String locationCode, Long hospitalId) {
        return repository.existsByLocationCodeAndHospitalId(locationCode, hospitalId);
    }

    @Override
    public void bulkUpdatePathPrefix(String oldPath, String newPath, Long hospitalId) {
        repository.bulkUpdatePathPrefix(oldPath, newPath, hospitalId);
    }

    @Override
    public void deleteById(Long id) {
        repository.deleteById(id);
    }

    @Override
    public long countByHospital(Long hospitalId) {
        return repository.countByHospitalId(hospitalId);
    }

    // ── Thùng rác (xóa mềm) ──

    @Override
    public void softDeleteBatch(List<Long> ids, Long deletedBy, java.util.UUID batch) {
        if (ids == null || ids.isEmpty()) return;
        repository.softDeleteBatch(ids, deletedBy, batch);
    }

    @Override
    public boolean restoreBatch(java.util.UUID batch) {
        return repository.restoreBatch(batch) > 0;
    }

    @Override
    public List<com.hospital.signage.application.port.out.LocationTrashItem> findTrash(Long hospitalId) {
        var rows = repository.findTrash(hospitalId);
        // Gom theo batch, mỗi batch là một lần xóa cây → hiện một mục theo gốc.
        java.util.Map<java.util.UUID, List<com.hospital.signage.adapter.out.persistence.repository.LocationTrashRow>> byBatch =
                rows.stream().collect(Collectors.groupingBy(
                        com.hospital.signage.adapter.out.persistence.repository.LocationTrashRow::getBatchId,
                        java.util.LinkedHashMap::new, Collectors.toList()));

        List<com.hospital.signage.application.port.out.LocationTrashItem> result = new java.util.ArrayList<>();
        for (var entry : byBatch.entrySet()) {
            var members = entry.getValue();
            java.util.Set<Long> idSet = members.stream()
                    .map(com.hospital.signage.adapter.out.persistence.repository.LocationTrashRow::getId)
                    .collect(Collectors.toSet());
            // Gốc = thành viên có cha KHÔNG nằm trong cụm (hoặc không có cha).
            var root = members.stream()
                    .filter(r -> r.getParentId() == null || !idSet.contains(r.getParentId()))
                    .findFirst()
                    .orElse(members.get(0));
            result.add(new com.hospital.signage.application.port.out.LocationTrashItem(
                    entry.getKey(), root.getId(), root.getCode(), root.getName(),
                    members.size(), root.getDeletedAt(), root.getDeletedBy()));
        }
        return result;
    }

    @Override
    public long countActiveById(Long id) {
        return repository.countActiveById(id);
    }

    @Override
    public Long findBatchRootParentId(java.util.UUID batch) {
        return repository.findBatchRootParentId(batch);
    }

    @Override
    public int purgeDeletedBefore(java.time.Instant cutoff) {
        return repository.purgeDeletedBefore(cutoff);
    }
}
