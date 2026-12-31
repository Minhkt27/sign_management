package com.hospital.signage.adapter.out.persistence.adapter;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hospital.signage.application.port.out.TenantRestorePort;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Khôi phục tại chỗ một viện bằng SQL thuần. Xem {@link TenantRestorePort}.
 *
 * <p>Nạp ngược dùng {@code json_populate_record(NULL::<bảng>, json)} để Postgres tự ép JSON về
 * đúng kiểu từng cột (timestamptz, jsonb, uuid...). Vì id được giữ nguyên nên sau khi chèn phải
 * {@code setval} lại các sequence (BIGSERIAL) về max toàn cục, tránh trùng id cho bản ghi mới sau này.
 */
@Component
@RequiredArgsConstructor
public class JdbcTenantRestoreAdapter implements TenantRestorePort {

    /** Xóa con trước cha (ngược thứ tự chèn). */
    private static final List<String> DELETE_ORDER = List.of(
            "map_edges", "map_nodes", "map_floors", "maintenance_tickets", "assets",
            "locations", "users", "sign_types", "roles", "hospitals");

    /** Chèn cha trước con. */
    private static final List<String> INSERT_ORDER = List.of(
            "hospitals", "roles", "sign_types", "users", "locations",
            "assets", "maintenance_tickets", "map_floors", "map_nodes", "map_edges");

    /** Các bảng dùng BIGSERIAL (có sequence cần reset). assets dùng UUID nên không có. */
    private static final List<String> SEQUENCE_TABLES = List.of(
            "hospitals", "roles", "sign_types", "users", "locations",
            "maintenance_tickets", "map_floors", "map_nodes", "map_edges");

    private final JdbcTemplate jdbc;
    // ObjectMapper nội bộ: ứng dụng không khai báo bean ObjectMapper, và ở đây chỉ cần đọc/ghi
    // JSON thô (không cần module thời gian hay cấu hình riêng) nên tự tạo là đủ và an toàn.
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Override
    public String currentSchemaVersion() {
        try {
            return jdbc.queryForObject(
                    "SELECT version FROM flyway_schema_history "
                            + "WHERE success = true AND version IS NOT NULL "
                            + "ORDER BY installed_rank DESC LIMIT 1",
                    String.class);
        } catch (Exception e) {
            return "unknown";
        }
    }

    @Override
    @Transactional
    public RestoreResult restoreHospital(long hospitalId, String expectedSchemaVersion,
                                         Map<String, List<String>> tables) {
        String actual = currentSchemaVersion();
        if (expectedSchemaVersion == null || !expectedSchemaVersion.equals(actual)) {
            // Chặn TRƯỚC khi xóa: lược đồ khác nhau thì hình dạng bảng có thể đã đổi, nạp ngược sẽ
            // lệch cột âm thầm. Thà từ chối còn hơn làm hỏng dữ liệu.
            throw new IllegalStateException(
                    "Gói sao lưu thuộc phiên bản lược đồ '" + expectedSchemaVersion
                            + "', hệ thống đang '" + actual + "'. Không thể khôi phục khi lệch phiên bản.");
        }

        // 1) Xóa sạch dữ liệu hiện tại của viện (con trước cha).
        for (String table : DELETE_ORDER) {
            String keyColumn = "hospitals".equals(table) ? "id" : "hospital_id";
            jdbc.update("DELETE FROM " + table + " WHERE " + keyColumn + " = ?", hospitalId);
        }

        // 2) Chèn lại từ gói (cha trước con). locations tự tham chiếu → sắp tô-pô trước.
        Map<String, Integer> inserted = new LinkedHashMap<>();
        for (String table : INSERT_ORDER) {
            List<String> rows = tables.getOrDefault(table, List.of());
            List<String> ordered = "locations".equals(table) ? topoSortLocations(rows, objectMapper) : rows;
            String sql = "INSERT INTO " + table
                    + " SELECT * FROM json_populate_record(NULL::" + table + ", ?::json)";
            for (String rowJson : ordered) {
                jdbc.update(sql, rowJson);
            }
            inserted.put(table, ordered.size());
        }

        // 3) Reset sequence về max toàn cục (id giữ nguyên nên con trỏ sequence phải vượt qua).
        for (String table : SEQUENCE_TABLES) {
            jdbc.queryForObject(
                    "SELECT setval(pg_get_serial_sequence(?, 'id'), "
                            + "GREATEST((SELECT COALESCE(MAX(id), 0) FROM " + table + "), 1), true)",
                    Long.class, table);
        }

        return new RestoreResult(inserted);
    }

    /**
     * Sắp các dòng locations sao cho cha luôn đứng trước con (vì {@code parent_id} tự tham chiếu,
     * FK kiểm ngay khi chèn). Dòng có {@code parent_id} null, hoặc trỏ ra ngoài lô (cha đã tồn tại
     * sẵn trong DB), được coi là sẵn sàng ngay. Ném {@link IllegalStateException} nếu phát hiện chu
     * trình (không thể xảy ra với cây hợp lệ).
     */
    static List<String> topoSortLocations(List<String> rows, ObjectMapper mapper) {
        record Loc(long id, Long parentId, String json) {}

        List<Loc> locs = new ArrayList<>(rows.size());
        Set<Long> batchIds = new LinkedHashSet<>();
        for (String json : rows) {
            try {
                JsonNode node = mapper.readTree(json);
                long id = node.get("id").asLong();
                JsonNode parent = node.get("parent_id");
                Long parentId = (parent == null || parent.isNull()) ? null : parent.asLong();
                locs.add(new Loc(id, parentId, json));
                batchIds.add(id);
            } catch (Exception e) {
                throw new IllegalStateException("Dòng locations trong gói sao lưu không hợp lệ: " + e.getMessage(), e);
            }
        }

        List<String> ordered = new ArrayList<>(locs.size());
        Set<Long> emitted = new LinkedHashSet<>();
        List<Loc> remaining = new ArrayList<>(locs);
        while (!remaining.isEmpty()) {
            boolean progressed = false;
            List<Loc> next = new ArrayList<>();
            for (Loc loc : remaining) {
                boolean parentReady = loc.parentId() == null
                        || !batchIds.contains(loc.parentId())   // cha ở ngoài lô → đã có sẵn
                        || emitted.contains(loc.parentId());
                if (parentReady) {
                    ordered.add(loc.json());
                    emitted.add(loc.id());
                    progressed = true;
                } else {
                    next.add(loc);
                }
            }
            if (!progressed) {
                throw new IllegalStateException("Cây vị trí trong gói sao lưu có chu trình — không thể khôi phục.");
            }
            remaining = next;
        }
        return ordered;
    }
}
