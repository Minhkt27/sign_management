package com.hospital.signage.application.port.out;

import java.time.Instant;

/**
 * Một sơ đồ tầng trong thùng rác (xóa LẺ, không kèm cây vị trí). Khi xóa sơ đồ, toàn bộ
 * điểm (node) và đường đi (edge) của nó cũng vào thùng rác cùng một delete_batch_id và được
 * khôi phục cùng nhau. {@code locationName} rỗng với sơ đồ tổng thể (campus = true).
 */
public record FloorTrashItem(Long id, String title, String locationName, boolean campus,
                             long nodeCount, Instant deletedAt, Long deletedBy) {
}
