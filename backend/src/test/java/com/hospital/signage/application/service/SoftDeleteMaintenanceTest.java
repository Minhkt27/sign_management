package com.hospital.signage.application.service;

import com.hospital.signage.application.port.out.AssetDatabasePort;
import com.hospital.signage.application.port.out.FileStoragePort;
import com.hospital.signage.application.port.out.LocationDatabasePort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SoftDeleteMaintenanceTest {

    @Mock private AssetDatabasePort assetDatabasePort;
    @Mock private LocationDatabasePort locationDatabasePort;
    @Mock private FileStoragePort fileStoragePort;

    @InjectMocks private SoftDeleteMaintenance maintenance;

    @Test
    void purge_xoaAnhMinIO_truocKhiXoaBanGhi_assetTruocLocation() {
        Instant cutoff = Instant.now();
        when(assetDatabasePort.findImageUrlsToPurge(cutoff)).thenReturn(List.of(
                "http://minio/signage-assets/a.jpg", "http://minio/signage-assets/b.jpg"));
        when(assetDatabasePort.purgeDeletedBefore(cutoff)).thenReturn(2);
        when(locationDatabasePort.purgeDeletedBefore(cutoff)).thenReturn(3);

        var result = maintenance.purgeExpired(cutoff);

        assertThat(result.assets()).isEqualTo(2);
        assertThat(result.locations()).isEqualTo(3);

        // Chỉ lấy phần tên file sau dấu '/' để xóa khỏi MinIO.
        verify(fileStoragePort).delete("a.jpg");
        verify(fileStoragePort).delete("b.jpg");

        // Thứ tự: xóa ảnh TRƯỚC khi xóa bản ghi asset (tránh ảnh mồ côi), và asset TRƯỚC
        // location (vì assets.location_id tham chiếu locations).
        var order = inOrder(fileStoragePort, assetDatabasePort, locationDatabasePort);
        order.verify(fileStoragePort, times(2)).delete(any());
        order.verify(assetDatabasePort).purgeDeletedBefore(cutoff);
        order.verify(locationDatabasePort).purgeDeletedBefore(cutoff);
    }

    @Test
    void purge_loiXoaAnhKhongLamHongCaLuot() {
        Instant cutoff = Instant.now();
        when(assetDatabasePort.findImageUrlsToPurge(cutoff)).thenReturn(List.of("http://minio/x/c.jpg"));
        // MinIO lỗi với một ảnh → vẫn phải tiếp tục xóa bản ghi.
        org.mockito.Mockito.doThrow(new RuntimeException("minio down")).when(fileStoragePort).delete("c.jpg");
        when(assetDatabasePort.purgeDeletedBefore(cutoff)).thenReturn(1);
        when(locationDatabasePort.purgeDeletedBefore(cutoff)).thenReturn(0);

        var result = maintenance.purgeExpired(cutoff);

        assertThat(result.assets()).isEqualTo(1);
        verify(assetDatabasePort).purgeDeletedBefore(cutoff);
    }
}
