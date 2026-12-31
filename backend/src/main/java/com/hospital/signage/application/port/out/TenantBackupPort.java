package com.hospital.signage.application.port.out;

import java.util.List;
import java.util.Map;

/**
 * Đọc toàn bộ dữ liệu thô của MỘT bệnh viện để phục vụ sao lưu/khôi phục riêng từng viện.
 *
 * <p>Khác với các port nghiệp vụ khác, port này cố tình đọc ở tầng thấp nhất (SQL thuần,
 * {@code row_to_json}) vì hai yêu cầu đặc thù của sao lưu:
 * <ul>
 *   <li><b>Gồm cả bản đã xóa mềm.</b> JPQL/Hibernate tự lọc {@code deleted_at IS NULL} qua
 *       {@code @SQLRestriction}; SQL thuần thì không, nên thấy trọn vẹn cả rác lẫn dữ liệu sống.</li>
 *   <li><b>Trung thành từng cột.</b> {@code row_to_json} để Postgres tự tuần tự hóa mọi kiểu
 *       (timestamptz, jsonb, uuid, mảng...) sang JSON, và khi khôi phục dùng
 *       {@code json_populate_record} để nạp ngược — round-trip không mất kiểu.</li>
 * </ul>
 *
 * <p>Phải chạy dưới ngữ cảnh {@code HospitalContext.SYSTEM} để RLS không chặn; bên gọi
 * (service) chịu trách nhiệm bọc {@code runAsSystem} TRƯỚC khi transaction mở kết nối.
 */
public interface TenantBackupPort {

    TenantExportData exportHospital(long hospitalId);

    /**
     * Dữ liệu một viện đã trích, tuần tự hóa sẵn sang JSON.
     *
     * @param schemaVersion phiên bản Flyway đang áp dụng lúc trích (để khôi phục kiểm tra khớp lược đồ)
     * @param tables bảng → danh sách dòng, mỗi dòng là một chuỗi JSON ({@code row_to_json}); thứ tự
     *               các bảng là thứ tự phụ thuộc khóa ngoại để khôi phục chèn lại theo đúng trình tự
     * @param imageUrls URL ảnh thô (biển báo, sơ đồ tầng...) cần kéo bytes từ kho lưu trữ
     */
    record TenantExportData(
            long hospitalId,
            String schemaVersion,
            Map<String, List<String>> tables,
            List<String> imageUrls
    ) {}
}
