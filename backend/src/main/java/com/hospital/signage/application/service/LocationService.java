package com.hospital.signage.application.service;

import com.hospital.signage.application.port.in.LocationUseCase;
import com.hospital.signage.application.port.out.AssetDatabasePort;
import com.hospital.signage.application.port.out.LocationDatabasePort;
import com.hospital.signage.domain.enums.LocationType;
import com.hospital.signage.domain.model.Location;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class LocationService implements LocationUseCase {

    private final LocationDatabasePort locationDatabasePort;
    private final AssetDatabasePort assetDatabasePort;
    private final com.hospital.signage.application.port.out.MapDatabasePort mapDatabasePort;
    private final MapGraphCache mapGraphCache;

    @Override
    @Transactional
    public Location createLocation(Location location) {
        Location parent = location.getParentId() != null
                ? locationDatabasePort.findById(location.getParentId())
                        .orElseThrow(() -> new IllegalArgumentException("Parent location not found"))
                : null;

        if (parent != null && !java.util.Objects.equals(parent.getHospitalId(), location.getHospitalId())) {
            throw new IllegalArgumentException("Vị trí cha thuộc bệnh viện khác.");
        }

        if (location.getLocationCode() == null || location.getLocationCode().trim().isEmpty()) {
            location.setLocationCode(generateLocationCode(location.getName(), parent, location.getHospitalId()));
        }

        if (location.getType() == null) {
            if (parent == null) {
                location.setType(LocationType.BUILDING);
            } else if (parent.getType() == LocationType.BUILDING) {
                location.setType(LocationType.FLOOR);
            } else if (parent.getType() == LocationType.FLOOR) {
                location.setType(LocationType.DEPARTMENT);
            } else {
                location.setType(LocationType.ROOM);
            }
        }

        String label = cleanForLtree(location.getLocationCode());
        location.setPath(parent != null ? parent.getPath() + "." + label : label);

        Location saved = locationDatabasePort.save(location);
        log.info("Location '{}' (id={}, code={}) created under parent {}",
                saved.getName(), saved.getId(), saved.getLocationCode(), saved.getParentId());
        return saved;
    }

    @Override
    public Optional<Location> getLocationById(Long id, Long callerHospitalId) {
        return locationDatabasePort.findById(id)
                .filter(loc -> callerHospitalId == null || callerHospitalId.equals(loc.getHospitalId()));
    }

    // Database trả theo thứ tự lưu vật lý (bản ghi vừa sửa có thể nhảy xuống cuối) nên giao
    // diện từng hiện "Tầng 4, Tầng 1, Tầng 2, Tầng 3". Sắp xếp ở đây thì cây vị trí lẫn mọi ô
    // chọn tòa/tầng/khoa đều đúng thứ tự mà không phải sửa từng chỗ phía giao diện.
    static final Comparator<Location> BY_NAME = Comparator
            .comparing(Location::getName, NaturalNameOrder.INSTANCE)
            .thenComparing(Location::getId, Comparator.nullsLast(Comparator.naturalOrder()));

    @Override
    public List<Location> getAllLocations(Long hospitalId) {
        return sortedByName(locationDatabasePort.findAllByHospital(hospitalId));
    }

    @Override
    public List<Location> getChildrenLocations(Long parentId, Long hospitalId) {
        return sortedByName(locationDatabasePort.findByParentIdAndHospital(parentId, hospitalId));
    }

    private static List<Location> sortedByName(List<Location> locations) {
        List<Location> sorted = new ArrayList<>(locations);
        sorted.sort(BY_NAME);
        return sorted;
    }

    @Override
    @Transactional
    public void deleteLocation(Long id, Long callerHospitalId) {
        Location existing = locationDatabasePort.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Location not found"));
        assertSameHospital(existing, callerHospitalId);

        // Chỉ vị trí con trực thuộc còn chặn xoá lẻ (phải xoá cả cây mới được). Biển báo và sơ đồ
        // tầng không còn chặn — chúng theo vị trí vào thùng rác (cascade) và khôi phục cùng cụm.
        long childCount = locationDatabasePort.countByParentId(id);
        if (childCount > 0) {
            throw new IllegalArgumentException(
                    "Không thể xóa vị trí này vì vẫn còn " + childCount + " vị trí con trực thuộc"
                    + ". Vui lòng chuyển hoặc xóa các dữ liệu đó trước.");
        }

        // Xóa mềm (thùng rác): vị trí + biển báo + sơ đồ tầng (kèm điểm/đường đi) cùng một
        // delete_batch_id để khôi phục nguyên vẹn.
        UUID batch = UUID.randomUUID();
        Long userId = com.hospital.signage.infrastructure.security.SecurityUtils.getCurrentUserId();
        locationDatabasePort.softDeleteBatch(List.of(id), userId, batch);
        assetDatabasePort.softDeleteByLocationIds(List.of(id), userId, batch);
        cascadeSoftDeleteFloors(List.of(id), userId, batch);
        log.info("Location {} moved to trash (with its assets and floor plans)", id);
    }

    /** Xóa mềm các sơ đồ tầng gắn với các vị trí này theo batch của cụm; làm mới cache tìm đường. */
    private void cascadeSoftDeleteFloors(List<Long> locationIds, Long userId, UUID batch) {
        List<Long> floorIds = mapDatabasePort.findActiveFloorIdsByLocationIds(locationIds);
        if (!floorIds.isEmpty()) {
            mapDatabasePort.softDeleteFloorsCascade(floorIds, userId, batch);
            mapGraphCache.invalidateAll();
        }
    }

    @Override
    @Transactional
    public Location updateLocation(Long id, Location locationDetails, Long callerHospitalId) {
        Location existing = locationDatabasePort.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Location not found"));
        assertSameHospital(existing, callerHospitalId);

        String oldPath = existing.getPath();
        existing.setName(locationDetails.getName());
        existing.setDescription(locationDetails.getDescription());

        if (locationDetails.getLocationCode() != null && !locationDetails.getLocationCode().equals(existing.getLocationCode())) {
            existing.setLocationCode(locationDetails.getLocationCode());
            String label = cleanForLtree(locationDetails.getLocationCode());
            if (existing.getParentId() != null) {
                Location parent = locationDatabasePort.findById(existing.getParentId())
                        .orElseThrow(() -> new IllegalArgumentException("Parent location not found"));
                existing.setPath(parent.getPath() + "." + label);
            } else {
                existing.setPath(label);
            }
        }

        Location updated = locationDatabasePort.save(existing);

        if (!updated.getPath().equals(oldPath)) {
            locationDatabasePort.bulkUpdatePathPrefix(oldPath, updated.getPath(), updated.getHospitalId());
            log.info("Location {} path updated: {} → {}", id, oldPath, updated.getPath());
        }

        return updated;
    }

    @Override
    public List<LocationTreeNode> getLocationTree(Long hospitalId) {
        List<Location> allLocations = locationDatabasePort.findAllByHospital(hospitalId);

        Map<Long, List<Location>> parentGroup = allLocations.stream()
                .filter(l -> l.getParentId() != null)
                .collect(Collectors.groupingBy(l -> l.getParentId()));

        List<Location> roots = allLocations.stream()
                .filter(l -> l.getParentId() == null)
                .sorted(BY_NAME)
                .collect(Collectors.toList());

        List<LocationTreeNode> tree = new ArrayList<>();
        for (Location root : roots) {
            tree.add(buildTreeNode(root, parentGroup));
        }

        return tree;
    }

    private LocationTreeNode buildTreeNode(Location node, Map<Long, List<Location>> parentGroup) {
        List<Location> children = sortedByName(parentGroup.getOrDefault(node.getId(), Collections.emptyList()));
        List<LocationTreeNode> childNodes = new ArrayList<>();
        for (Location child : children) {
            childNodes.add(buildTreeNode(child, parentGroup));
        }
        return new LocationTreeNode(node, childNodes);
    }

    // Generates a readable code like "TANG_1" or "B_A_TANG_1" based on parent code + name.
    // Appends a numeric suffix (_2, _3 ...) if the base code already exists.
    private String generateLocationCode(String name, Location parent, Long hospitalId) {
        String segment = CodeGenerator.normalizeToSegment(name, "LOC");
        String base = parent != null ? parent.getLocationCode() + "_" + segment : segment;
        return CodeGenerator.generateUnique(base, code -> locationDatabasePort.existsByLocationCode(code, hospitalId));
    }

    private String cleanForLtree(String input) {
        if (input == null) return "";
        return input.replaceAll("[^a-zA-Z0-9_]", "_");
    }

    // callerHospitalId == null nghĩa là SUPER_ADMIN, không giới hạn viện nào.
    @Override
    public DeleteImpact getDeleteImpact(Long id, Long callerHospitalId) {
        Location root = locationDatabasePort.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Location not found"));
        assertSameHospital(root, callerHospitalId);
        return impactOf(root, subtreeDeepestLast(root));
    }

    @Override
    @Transactional
    public void deleteLocationTree(Long id, Long callerHospitalId) {
        Location root = locationDatabasePort.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Location not found"));
        assertSameHospital(root, callerHospitalId);
        List<Location> subtree = subtreeDeepestLast(root);
        // Tính lại ngay trong giao dịch xoá, không tin con số người dùng đã xem: giữa lúc mở
        // hộp xác nhận và lúc bấm, người khác có thể vừa gắn biển vào một phòng trong cây.
        DeleteImpact impact = impactOf(root, subtree);
        if (!impact.blockers().isEmpty()) {
            throw new IllegalArgumentException("Không thể xóa \"" + root.getName() + "\" vì trong đó vẫn còn "
                    + String.join(", ", impact.blockers()) + ". Vui lòng chuyển hoặc xóa các dữ liệu đó trước.");
        }
        // Xóa mềm cả cụm (vị trí + biển báo + sơ đồ tầng) với một delete_batch_id chung → khôi
        // phục nguyên vẹn cả cây sau này. Biển báo và sơ đồ theo cây vào thùng rác, không còn chặn xoá.
        UUID batch = UUID.randomUUID();
        Long userId = com.hospital.signage.infrastructure.security.SecurityUtils.getCurrentUserId();
        List<Long> ids = subtree.stream().map(Location::getId).collect(Collectors.toList());
        locationDatabasePort.softDeleteBatch(ids, userId, batch);
        assetDatabasePort.softDeleteByLocationIds(ids, userId, batch);
        cascadeSoftDeleteFloors(ids, userId, batch);
        log.warn("Location {} '{}' moved to trash with {} descendant(s), their assets and floor plans",
                id, root.getName(), subtree.size() - 1);
    }

    @Override
    public List<com.hospital.signage.application.port.out.LocationTrashItem> getLocationTrash(Long hospitalId) {
        return locationDatabasePort.findTrash(hospitalId);
    }

    @Override
    @Transactional
    public void restoreLocationBatch(UUID batchId, Long callerHospitalId) {
        // Cha của gốc cụm phải đang hoạt động; nếu cha vẫn trong thùng rác thì con khôi phục sẽ mồ côi.
        Long rootParentId = locationDatabasePort.findBatchRootParentId(batchId);
        if (rootParentId != null && locationDatabasePort.countActiveById(rootParentId) == 0) {
            throw new IllegalStateException(
                    "Không thể khôi phục: vị trí cha đang nằm trong thùng rác. Hãy khôi phục vị trí cha trước.");
        }
        boolean restored;
        try {
            restored = locationDatabasePort.restoreBatch(batchId);
            // Khôi phục luôn biển báo và sơ đồ tầng (kèm điểm/đường đi) đã theo cụm vào thùng rác
            // (cùng transaction → cùng thành công hoặc cùng rollback). Mã trùng ném DataIntegrityViolationException.
            assetDatabasePort.restoreByBatch(batchId);
            mapDatabasePort.restoreFloorsByBatch(batchId);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            throw new IllegalStateException(
                    "Không thể khôi phục: mã vị trí, mã biển báo hoặc sơ đồ tầng đã được dùng cho mục khác. "
                    + "Hãy đổi/xóa mục đang dùng rồi thử lại.");
        }
        if (!restored) {
            throw new IllegalArgumentException("Không tìm thấy mục cần khôi phục trong thùng rác.");
        }
        // Sơ đồ có thể vừa được khôi phục → làm mới cache tìm đường.
        mapGraphCache.invalidateAll();
        log.info("Location batch {} restored from trash (with its assets and floor plans)", batchId);
    }

    /** Vị trí gốc + mọi vị trí con cháu, cha luôn đứng trước con. */
    private List<Location> subtreeDeepestLast(Location root) {
        Map<Long, List<Location>> byParent = new HashMap<>();
        for (Location l : locationDatabasePort.findAllByHospital(root.getHospitalId())) {
            if (l.getParentId() != null) byParent.computeIfAbsent(l.getParentId(), k -> new ArrayList<>()).add(l);
        }
        List<Location> ordered = new ArrayList<>();
        Deque<Location> queue = new ArrayDeque<>(List.of(root));
        Set<Long> visited = new HashSet<>();
        while (!queue.isEmpty()) {
            Location current = queue.poll();
            if (!visited.add(current.getId())) continue; // phòng dữ liệu lỗi tạo vòng lặp cha-con
            ordered.add(current);
            queue.addAll(byParent.getOrDefault(current.getId(), List.of()));
        }
        return ordered;
    }

    private DeleteImpact impactOf(Location root, List<Location> subtree) {
        Map<String, Integer> byType = new LinkedHashMap<>();
        long assets = 0;
        int floorPlans = 0;
        for (Location l : subtree) {
            if (l != root) byType.merge(typeLabel(l.getType()), 1, Integer::sum);
            assets += assetDatabasePort.countByLocationId(l.getId());
            if (mapDatabasePort.findFloorByLocationId(l.getId()).isPresent()) floorPlans++;
        }
        // Biển báo và sơ đồ tầng KHÔNG còn chặn xoá — chúng theo cây vào thùng rác (cascade) và
        // khôi phục cùng cụm. blockers rỗng = xóa được. assetCount/floorCount để hộp xác nhận báo
        // trước sẽ có bao nhiêu biển và sơ đồ cùng vào thùng rác.
        List<String> blockers = new ArrayList<>();
        return new DeleteImpact(root.getId(), root.getName(), subtree.size() - 1, byType,
                (int) assets, floorPlans, blockers);
    }

    private static String typeLabel(LocationType type) {
        if (type == null) return "Vị trí";
        return switch (type) {
            case BUILDING -> "Tòa";
            case FLOOR -> "Tầng";
            case DEPARTMENT -> "Khoa";
            case ROOM -> "Phòng";
        };
    }

    private void assertSameHospital(Location location, Long callerHospitalId) {
        if (callerHospitalId != null && !callerHospitalId.equals(location.getHospitalId())) {
            throw new com.hospital.signage.domain.exception.HospitalScopeException(
                    "Không có quyền truy cập vị trí thuộc bệnh viện khác.");
        }
    }
}
