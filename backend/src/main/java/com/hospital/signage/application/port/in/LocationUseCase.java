package com.hospital.signage.application.port.in;

import com.hospital.signage.application.port.out.LocationTrashItem;
import com.hospital.signage.domain.model.Location;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface LocationUseCase {
    Location createLocation(Location location);
    Location updateLocation(Long id, Location location, Long callerHospitalId);
    Optional<Location> getLocationById(Long id, Long callerHospitalId);
    List<Location> getAllLocations(Long hospitalId);
    List<Location> getChildrenLocations(Long parentId, Long hospitalId);
    void deleteLocation(Long id, Long callerHospitalId);

    /** Xoá sẽ kéo theo những gì — dùng để hiện hộp xác nhận trước khi xoá cả cây. */
    DeleteImpact getDeleteImpact(Long id, Long callerHospitalId);

    /** Xoá vị trí cùng toàn bộ vị trí con. Biển báo và sơ đồ tầng bên trong cũng vào thùng rác cùng cụm. */
    void deleteLocationTree(Long id, Long callerHospitalId);

    /** Các cụm vị trí trong thùng rác của một viện (SUPER_ADMIN: hospitalId=null → tất cả). */
    List<LocationTrashItem> getLocationTrash(Long hospitalId);
    /** Khôi phục nguyên một cụm (cả cây) theo batch. Ném lỗi nếu mã trùng hoặc cha đã bị xóa. */
    void restoreLocationBatch(UUID batchId, Long callerHospitalId);

    /**
     * @param descendantsByType số vị trí con theo loại, ví dụ "Phòng" → 12
     * @param assetCount        số biển báo sẽ vào thùng rác cùng (cascade, vẫn khôi phục được)
     * @param floorCount        số sơ đồ tầng sẽ vào thùng rác cùng (cascade, vẫn khôi phục được)
     * @param blockers          những thứ còn chặn việc xoá; rỗng = xoá được
     */
    record DeleteImpact(Long id, String name, int descendantCount, Map<String, Integer> descendantsByType,
                        int assetCount, int floorCount, List<String> blockers) {
    }
    List<LocationTreeNode> getLocationTree(Long hospitalId);

    class LocationTreeNode {
        private Long id;
        private String locationCode;
        private String name;
        private Long parentId;
        private String path;
        private String description;
        private List<LocationTreeNode> children;

        public LocationTreeNode(Location location, List<LocationTreeNode> children) {
            this.id = location.getId();
            this.locationCode = location.getLocationCode();
            this.name = location.getName();
            this.parentId = location.getParentId();
            this.path = location.getPath();
            this.description = location.getDescription();
            this.children = children;
        }

        // Getters and Setters
        public Long getId() { return id; }
        public String getLocationCode() { return locationCode; }
        public String getName() { return name; }
        public Long getParentId() { return parentId; }
        public String getPath() { return path; }
        public String getDescription() { return description; }
        public List<LocationTreeNode> getChildren() { return children; }
        public void setChildren(List<LocationTreeNode> children) { this.children = children; }
    }
}
