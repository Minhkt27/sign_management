package com.hospital.signage.application.service;

import com.hospital.signage.application.port.out.AssetDatabasePort;
import com.hospital.signage.application.port.out.FileStoragePort;
import com.hospital.signage.application.port.out.LocationDatabasePort;
import com.hospital.signage.application.port.out.MapDatabasePort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SoftDeleteMaintenanceTest {

    @Mock private AssetDatabasePort assetDatabasePort;
    @Mock private LocationDatabasePort locationDatabasePort;
    @Mock private MapDatabasePort mapDatabasePort;
    @Mock private FileStoragePort fileStoragePort;

    @InjectMocks private SoftDeleteMaintenance maintenance;

    @Test
    void purge_xoaAnhMinIO_truocKhiXoaBanGhi_assetVaFloorTruocLocation() {
        Instant cutoff = Instant.now();
        when(assetDatabasePort.findImageUrlsToPurge(cutoff)).thenReturn(List.of(
                "http://minio/signage-assets/a.jpg", "http://minio/signage-assets/b.jpg"));
        when(mapDatabasePort.findFloorImageUrlsToPurge(cutoff)).thenReturn(List.of(
                "http://minio/signage-assets/f.jpg"));
        when(assetDatabasePort.purgeDeletedBefore(cutoff)).thenReturn(2);
        when(mapDatabasePort.purgeFloorsDeletedBefore(cutoff)).thenReturn(1);
        when(locationDatabasePort.purgeDeletedBefore(cutoff)).thenReturn(3);

        var result = maintenance.purgeExpired(cutoff);

        assertThat(result.assets()).isEqualTo(2);
        assertThat(result.floors()).isEqualTo(1);
        assertThat(result.locations()).isEqualTo(3);

        // Chỉ lấy phần tên file sau dấu '/' để xóa khỏi MinIO.
        verify(fileStoragePort).delete("a.jpg");
        verify(fileStoragePort).delete("b.jpg");
        verify(fileStoragePort).delete("f.jpg");

        // Thứ tự: xóa ảnh TRƯỚC khi xóa bản ghi (tránh ảnh mồ côi); asset và sơ đồ tầng TRƯỚC
        // location (vì assets.location_id và map_floors.location_id đều tham chiếu locations).
        var order = inOrder(fileStoragePort, assetDatabasePort, mapDatabasePort, locationDatabasePort);
        order.verify(fileStoragePort).delete("a.jpg");
        order.verify(fileStoragePort).delete("b.jpg");
        order.verify(fileStoragePort).delete("f.jpg");
        order.verify(assetDatabasePort).purgeDeletedBefore(cutoff);
        order.verify(mapDatabasePort).purgeFloorsDeletedBefore(cutoff);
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
