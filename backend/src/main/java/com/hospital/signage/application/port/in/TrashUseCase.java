package com.hospital.signage.application.port.in;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Thùng rác gộp (biển báo + vị trí) cho một bệnh viện, kèm tên người xóa và hạn tự dọn. */
public interface TrashUseCase {

    TrashContents getTrash(Long hospitalId);

    record TrashContents(List<AssetTrashView> assets, List<LocationTrashView> locations,
                         List<FloorTrashView> floors) {
    }

    record AssetTrashView(UUID id, String code, String name,
                          Instant deletedAt, String deletedByName, Instant purgeAt) {
    }

    record LocationTrashView(UUID batchId, String rootName, String rootCode, int itemCount,
                             int assetCount, int floorCount, Instant deletedAt, String deletedByName, Instant purgeAt) {
    }

    /** Một sơ đồ tầng xóa lẻ trong thùng rác. name đã resolve (tiêu đề / tên vị trí / "Sơ đồ tổng thể"). */
    record FloorTrashView(Long id, String name, boolean campus, long nodeCount,
                          Instant deletedAt, String deletedByName, Instant purgeAt) {
    }
}
