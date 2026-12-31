package com.hospital.signage.application.port.out;

import java.io.InputStream;

public interface FileStoragePort {
    String store(String filename, InputStream content, long size, String contentType);
    void delete(String objectName);

    /**
     * Tải toàn bộ nội dung một object từ kho lưu trữ về bộ nhớ.
     *
     * <p>Dùng khi sao lưu một viện: cần gom bytes ảnh (biển báo, sơ đồ tầng...) đóng vào gói
     * backup. Ném {@link java.io.IOException} nếu object không tồn tại hoặc đọc lỗi — bên gọi
     * tự quyết bỏ qua ảnh thiếu hay dừng cả lượt.
     *
     * @param objectName tên object trong kho (phần sau dấu '/' cuối của image URL)
     * @return nội dung đầy đủ của object
     */
    byte[] download(String objectName) throws java.io.IOException;
}
