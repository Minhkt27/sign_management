package com.hospital.signage.application.port.in;

import java.io.InputStream;
import java.nio.file.Path;
import java.util.Map;

/**
 * Sao lưu/khôi phục dữ liệu riêng từng bệnh viện. Chỉ SUPER_ADMIN (quyền HOSPITAL_MANAGE) được
 * gọi — đây là thao tác xuyên viện, chạm dữ liệu nhạy cảm (gồm cả tài khoản và mật khẩu băm).
 */
public interface TenantBackupUseCase {

    /**
     * Xuất một gói sao lưu đã mã hóa cho một viện ra tệp tạm trên đĩa, rồi trả về đường dẫn để
     * tầng web stream về client và tự xóa sau khi gửi xong.
     *
     * @param hospitalId id viện cần sao lưu
     * @param passphrase passphrase người dùng nhập để mã hóa gói; KHÔNG được lưu lại ở đâu
     * @return thông tin gói đã tạo (đường dẫn tệp tạm + tên tệp gợi ý để tải)
     */
    BackupArchive exportHospital(long hospitalId, char[] passphrase);

    /**
     * Khôi phục TẠI CHỖ một viện từ gói sao lưu đã mã hóa: giải mã, kiểm tra khớp (đúng viện, đúng
     * phiên bản lược đồ), tự chụp an toàn trạng thái hiện tại, rồi ghi đè giữ nguyên id.
     *
     * @param hospitalId viện mục tiêu; PHẢI khớp hospitalId ghi trong gói
     * @param encryptedArchive luồng gói {@code .sigbak} đã mã hóa
     * @param passphrase passphrase để giải mã gói (và mã hóa bản chụp an toàn); KHÔNG lưu lại
     * @return tóm tắt kết quả khôi phục
     */
    RestoreSummary restoreHospital(long hospitalId, InputStream encryptedArchive, char[] passphrase);

    /**
     * @param file tệp tạm chứa gói sao lưu đã mã hóa; bên gọi phải xóa sau khi dùng xong
     * @param filename tên tệp gợi ý khi tải (ví dụ {@code backup-BVXYZ-20261230-1530.sigbak})
     */
    record BackupArchive(Path file, String filename) {}

    /**
     * @param hospitalId viện đã khôi phục
     * @param insertedCounts số dòng chèn lại mỗi bảng
     * @param imagesRestored số ảnh đã đẩy lại kho lưu trữ
     * @param imagesFailed số ảnh đẩy lại thất bại (dữ liệu DB vẫn nguyên, có thể đẩy lại sau)
     * @param safetySnapshotFilename tên tệp bản chụp an toàn (trạng thái trước khi khôi phục) trên server
     */
    record RestoreSummary(
            long hospitalId,
            Map<String, Integer> insertedCounts,
            int imagesRestored,
            int imagesFailed,
            String safetySnapshotFilename
    ) {}
}
