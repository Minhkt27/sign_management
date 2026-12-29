package com.hospital.signage.application.port.out;

import java.time.Instant;
import java.util.UUID;

/**
 * Một mục vị trí trong thùng rác — đại diện cho cả một lần "xóa cây" (gom theo delete_batch_id).
 * itemCount là tổng số vị trí trong cụm; rootName/rootCode là vị trí gốc của cây đã xóa.
 */
public record LocationTrashItem(UUID batchId, Long rootId, String rootCode, String rootName,
                                int itemCount, Instant deletedAt, Long deletedBy) {
}
