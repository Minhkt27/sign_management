package com.hospital.signage.application.port.out;

import java.util.List;
import java.util.Map;

/**
 * Khôi phục TẠI CHỖ dữ liệu một viện: xóa sạch dữ liệu hiện tại của viện rồi nạp lại từ gói sao
 * lưu, GIỮ NGUYÊN id. Xem {@link TenantBackupPort} về lý do làm việc ở tầng SQL thuần.
 *
 * <p>Toàn bộ thao tác ghi phải nằm trong MỘT transaction để có tính nguyên tử: nếu bất kỳ bước nào
 * hỏng, DB tự quay lui, dữ liệu viện còn nguyên. Ngữ cảnh RLS phải là SYSTEM trước khi transaction
 * mở kết nối — việc của service bọc ngoài, không phải adapter.
 *
 * <p>CHỈ chạm dữ liệu của viện mục tiêu: user/role toàn cục (hospital_id NULL) và các viện khác
 * không bị động tới.
 */
public interface TenantRestorePort {

    /** Phiên bản lược đồ Flyway đang áp dụng, để so khớp với gói trước khi khôi phục. */
    String currentSchemaVersion();

    /**
     * Khôi phục một viện trong một transaction. Kiểm tra khớp lược đồ TRƯỚC khi xóa — lệch thì ném
     * {@link IllegalStateException} và không xóa gì.
     *
     * @param hospitalId viện mục tiêu (phải khớp hospitalId trong gói — bên gọi tự kiểm)
     * @param expectedSchemaVersion phiên bản lược đồ ghi trong gói
     * @param tables bảng → danh sách dòng JSON (thứ tự khóa ngoại), như {@link TenantBackupPort} xuất
     * @return số dòng đã chèn lại mỗi bảng
     */
    RestoreResult restoreHospital(long hospitalId, String expectedSchemaVersion,
                                  Map<String, List<String>> tables);

    record RestoreResult(Map<String, Integer> insertedCounts) {}
}
