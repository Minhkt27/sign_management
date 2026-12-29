package com.hospital.signage.adapter.out.persistence.repository;

import java.time.Instant;
import java.util.UUID;

/**
 * Dòng vị trí đang nằm trong thùng rác (projection cho native query). Một lần xóa cây gồm
 * nhiều vị trí cùng một delete_batch_id; tầng service gom lại thành một mục theo gốc.
 */
public interface LocationTrashRow {
    Long getId();
    String getCode();
    String getName();
    Long getParentId();
    Instant getDeletedAt();
    Long getDeletedBy();
    UUID getBatchId();
}
