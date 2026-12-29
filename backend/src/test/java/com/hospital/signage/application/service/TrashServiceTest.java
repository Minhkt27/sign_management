package com.hospital.signage.application.service;

import com.hospital.signage.application.port.in.AssetUseCase;
import com.hospital.signage.application.port.in.LocationUseCase;
import com.hospital.signage.application.port.in.MapUseCase;
import com.hospital.signage.application.port.out.AssetTrashItem;
import com.hospital.signage.application.port.out.FloorTrashItem;
import com.hospital.signage.application.port.out.LocationTrashItem;
import com.hospital.signage.application.port.out.UserDatabasePort;
import com.hospital.signage.domain.model.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TrashServiceTest {

    @Mock private AssetUseCase assetUseCase;
    @Mock private LocationUseCase locationUseCase;
    @Mock private MapUseCase mapUseCase;
    @Mock private UserDatabasePort userDatabasePort;

    @InjectMocks private TrashService trashService;

    @BeforeEach
    void setUp() {
        // @Value không chạy trong unit test thuần → nạp tay 14 ngày.
        ReflectionTestUtils.setField(trashService, "retentionDays", 14);
    }

    @Test
    void getTrash_doiIdNguoiXoaSangTen_vaTinhHanTuDon() {
        Instant deletedAt = Instant.parse("2026-12-01T00:00:00Z");
        UUID batchId = UUID.randomUUID();
        when(assetUseCase.getAssetTrash(1L)).thenReturn(List.of(
                new AssetTrashItem(UUID.randomUUID(), "A-001", "Biển A", deletedAt, 7L)));
        when(locationUseCase.getLocationTrash(1L)).thenReturn(List.of(
                new LocationTrashItem(batchId, 30L, "KHOA", "Khoa Nội", 4, deletedAt, 8L)));
        when(assetUseCase.countAssetsInBatch(batchId)).thenReturn(5L); // 5 biển cascade theo cụm
        when(mapUseCase.countFloorsInBatch(batchId)).thenReturn(2L);   // 2 sơ đồ cascade theo cụm
        // Sơ đồ xóa lẻ: tiêu đề rỗng → nhãn lấy theo tên vị trí ("Sơ đồ Tầng 3").
        when(mapUseCase.getFloorTrash(1L)).thenReturn(List.of(
                new FloorTrashItem(50L, null, "Tầng 3", false, 12L, deletedAt, 7L)));
        when(userDatabasePort.findById(7L)).thenReturn(Optional.of(User.builder().id(7L).username("adminA").fullName("Nguyễn Văn A").build()));
        // Không có fullName → rơi về username.
        when(userDatabasePort.findById(8L)).thenReturn(Optional.of(User.builder().id(8L).username("tech1").fullName(" ").build()));

        var contents = trashService.getTrash(1L);

        assertThat(contents.assets()).hasSize(1);
        assertThat(contents.assets().get(0).deletedByName()).isEqualTo("Nguyễn Văn A");
        assertThat(contents.assets().get(0).purgeAt()).isEqualTo(deletedAt.plus(Duration.ofDays(14)));

        assertThat(contents.locations()).hasSize(1);
        assertThat(contents.locations().get(0).deletedByName()).isEqualTo("tech1");
        assertThat(contents.locations().get(0).itemCount()).isEqualTo(4);
        assertThat(contents.locations().get(0).assetCount()).isEqualTo(5);
        assertThat(contents.locations().get(0).floorCount()).isEqualTo(2);
        assertThat(contents.locations().get(0).purgeAt()).isEqualTo(deletedAt.plus(Duration.ofDays(14)));

        assertThat(contents.floors()).hasSize(1);
        assertThat(contents.floors().get(0).name()).isEqualTo("Sơ đồ Tầng 3");
        assertThat(contents.floors().get(0).campus()).isFalse();
        assertThat(contents.floors().get(0).nodeCount()).isEqualTo(12);
        assertThat(contents.floors().get(0).deletedByName()).isEqualTo("Nguyễn Văn A");
        assertThat(contents.floors().get(0).purgeAt()).isEqualTo(deletedAt.plus(Duration.ofDays(14)));
    }

    @Test
    void getTrash_cacheTenNguoiXoa_khongTraCungUserNhieuLan() {
        Instant deletedAt = Instant.parse("2026-12-01T00:00:00Z");
        when(assetUseCase.getAssetTrash(1L)).thenReturn(List.of(
                new AssetTrashItem(UUID.randomUUID(), "A-001", "Biển A", deletedAt, 7L),
                new AssetTrashItem(UUID.randomUUID(), "A-002", "Biển B", deletedAt, 7L)));
        when(locationUseCase.getLocationTrash(1L)).thenReturn(List.of());
        when(userDatabasePort.findById(7L)).thenReturn(Optional.of(User.builder().id(7L).username("adminA").fullName("Admin A").build()));

        trashService.getTrash(1L);

        // Hai biển cùng người xóa → chỉ tra DB một lần nhờ cache.
        verify(userDatabasePort, times(1)).findById(7L);
    }
}
