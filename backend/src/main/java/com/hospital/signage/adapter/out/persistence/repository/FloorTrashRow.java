package com.hospital.signage.adapter.out.persistence.repository;

import java.time.Instant;

/**
 * Dòng sơ đồ tầng đang nằm trong thùng rác (projection cho native query). Chỉ gồm sơ đồ bị xóa
 * LẺ; sơ đồ bị xóa kèm theo cây vị trí được gộp trong mục cụm vị trí (xem LocationTrashRow).
 * Xóa một sơ đồ sẽ cascade sang nodes/edges của nó trong cùng một delete_batch_id.
 */
public interface FloorTrashRow {
    Long getId();
    String getTitle();
    String getLocationName();
    boolean getCampus();
    long getNodeCount();
    Instant getDeletedAt();
    Long getDeletedBy();
}
