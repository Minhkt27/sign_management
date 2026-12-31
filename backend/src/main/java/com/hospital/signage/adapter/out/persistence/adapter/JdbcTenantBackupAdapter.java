package com.hospital.signage.adapter.out.persistence.adapter;

import com.hospital.signage.application.port.out.TenantBackupPort;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Trích dữ liệu một viện bằng SQL thuần. Xem {@link TenantBackupPort} về lý do không dùng JPA.
 *
 * <p>Toàn bộ đọc nằm trong một transaction {@code REPEATABLE_READ} để gói backup là một ảnh chụp
 * nhất quán tại một thời điểm — không bị lẫn thay đổi xảy ra giữa chừng. Ngữ cảnh RLS phải là
 * SYSTEM trước khi transaction mở kết nối; đó là việc của service bọc ngoài (xem
 * {@code TenantBackupService}), không phải của adapter này.
 */
@Component
@RequiredArgsConstructor
public class JdbcTenantBackupAdapter implements TenantBackupPort {

    /**
     * Danh sách bảng cần sao lưu, theo thứ tự phụ thuộc khóa ngoại (cha trước con) để khi khôi
     * phục chèn lại không vỡ ràng buộc. Cố ý LOẠI {@code notifications} (thông báo) theo quyết
     * định phạm vi sao lưu. Đây là hằng số do lập trình viên kiểm soát — KHÔNG lấy từ input người
     * dùng — nên ghép thẳng vào câu SQL là an toàn (không có nguy cơ SQL injection).
     */
    private static final List<String> TABLES_IN_ORDER = List.of(
            "hospitals",
            "roles",
            "sign_types",
            "users",
            "locations",
            "assets",
            "maintenance_tickets",
            "map_floors",
            "map_nodes",
            "map_edges"
    );

    private final JdbcTemplate jdbc;

    @Override
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public TenantExportData exportHospital(long hospitalId) {
        String schemaVersion = currentSchemaVersion();

        Map<String, List<String>> tables = new LinkedHashMap<>();
        for (String table : TABLES_IN_ORDER) {
            // hospitals lọc theo chính id; mọi bảng còn lại đều có cột hospital_id.
            String keyColumn = "hospitals".equals(table) ? "id" : "hospital_id";
            String sql = "SELECT row_to_json(t) FROM " + table + " t WHERE t." + keyColumn
                    + " = ? ORDER BY t.id";
            tables.put(table, jdbc.queryForList(sql, String.class, hospitalId));
        }

        List<String> imageUrls = new ArrayList<>();
        imageUrls.addAll(nonBlankColumn("assets", "image_url", hospitalId));
        imageUrls.addAll(nonBlankColumn("maintenance_tickets", "image_before", hospitalId));
        imageUrls.addAll(nonBlankColumn("maintenance_tickets", "image_after", hospitalId));
        imageUrls.addAll(nonBlankColumn("map_floors", "image_url", hospitalId));

        return new TenantExportData(hospitalId, schemaVersion, tables, imageUrls);
    }

    private List<String> nonBlankColumn(String table, String column, long hospitalId) {
        String sql = "SELECT " + column + " FROM " + table
                + " WHERE hospital_id = ? AND " + column + " IS NOT NULL AND " + column + " <> ''";
        return jdbc.queryForList(sql, String.class, hospitalId);
    }

    private String currentSchemaVersion() {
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
}
