package com.hospital.signage.adapter.out.persistence.repository;

import java.time.Instant;
import java.util.UUID;

/** Dòng biển báo đang nằm trong thùng rác (projection cho native query). */
public interface AssetTrashRow {
    UUID getId();
    String getCode();
    String getName();
    Instant getDeletedAt();
    Long getDeletedBy();
}
