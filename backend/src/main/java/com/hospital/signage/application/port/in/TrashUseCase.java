package com.hospital.signage.application.port.in;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Thùng rác gộp (biển báo + vị trí) cho một bệnh viện, kèm tên người xóa và hạn tự dọn. */
public interface TrashUseCase {

    TrashContents getTrash(Long hospitalId);

    record TrashContents(List<AssetTrashView> assets, List<LocationTrashView> locations) {
    }

    record AssetTrashView(UUID id, String code, String name,
                          Instant deletedAt, String deletedByName, Instant purgeAt) {
    }

    record LocationTrashView(UUID batchId, String rootName, String rootCode, int itemCount,
                             int assetCount, Instant deletedAt, String deletedByName, Instant purgeAt) {
    }
}
