package com.hospital.signage.application.service;

import com.hospital.signage.application.port.out.AssetDatabasePort;
import com.hospital.signage.application.port.out.LocationDatabasePort;
import com.hospital.signage.application.port.out.MapDatabasePort;
import com.hospital.signage.domain.model.Location;
import com.hospital.signage.domain.model.MapFloor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LocationServiceTest {

    @Mock private LocationDatabasePort locationDatabasePort;
    @Mock private AssetDatabasePort assetDatabasePort;
    @Mock private MapDatabasePort mapDatabasePort;
    @Mock private MapGraphCache mapGraphCache;

    @InjectMocks private LocationService locationService;

    private static final Long LOCATION_ID = 15L;
    private static final Long HOSPITAL_ID = 1L;

    @BeforeEach
    void setUp() {
        Location location = Location.builder()
                .id(LOCATION_ID).locationCode("TANG_1").name("Tầng 1")
                .hospitalId(HOSPITAL_ID).path("TOA_A.TANG_1")
                .build();
        lenient().when(locationDatabasePort.findById(LOCATION_ID)).thenReturn(Optional.of(location));
        lenient().when(locationDatabasePort.countByParentId(LOCATION_ID)).thenReturn(0L);
        lenient().when(assetDatabasePort.countByLocationId(LOCATION_ID)).thenReturn(0L);
        lenient().when(mapDatabasePort.findFloorByLocationId(LOCATION_ID)).thenReturn(Optional.empty());
    }

    @Test
    void viTriTrong_xoaDuoc() {
        locationService.deleteLocation(LOCATION_ID, HOSPITAL_ID);

        // Xóa mềm: một vị trí lẻ cũng đi kèm một delete_batch_id riêng; KHÔNG xóa cứng.
        // getCurrentUserId() trả null trong unit test (không có ngữ cảnh đăng nhập).
        verify(locationDatabasePort).softDeleteBatch(eq(List.of(LOCATION_ID)), isNull(), any(UUID.class));
        // Biển báo trong vị trí cũng cascade vào thùng rác cùng cụm.
        verify(assetDatabasePort).softDeleteByLocationIds(eq(List.of(LOCATION_ID)), isNull(), any(UUID.class));
        verify(locationDatabasePort, never()).deleteById(any());
    }

    // Phase 1b: sơ đồ tầng KHÔNG còn chặn xoá — theo vị trí vào thùng rác (cascade) cùng một
    // delete_batch_id, và làm mới cache tìm đường.
    @Test
    void viTriCoSoDoTang_cascadeVaoThungRac_khongChan() {
        when(mapDatabasePort.findActiveFloorIdsByLocationIds(List.of(LOCATION_ID))).thenReturn(List.of(3L));

        locationService.deleteLocation(LOCATION_ID, HOSPITAL_ID);

        org.mockito.ArgumentCaptor<UUID> locBatch = org.mockito.ArgumentCaptor.forClass(UUID.class);
        org.mockito.ArgumentCaptor<UUID> floorBatch = org.mockito.ArgumentCaptor.forClass(UUID.class);
        verify(locationDatabasePort).softDeleteBatch(eq(List.of(LOCATION_ID)), isNull(), locBatch.capture());
        verify(mapDatabasePort).softDeleteFloorsCascade(eq(List.of(3L)), isNull(), floorBatch.capture());
        assertThat(floorBatch.getValue()).isEqualTo(locBatch.getValue());
        verify(mapGraphCache).invalidateAll();
        verify(locationDatabasePort, never()).deleteById(any());
    }

    // Chỉ vị trí con trực thuộc còn chặn xoá lẻ (phải xoá cả cây). Biển báo và sơ đồ tầng không chặn.
    @Test
    void viTriConTrucThuoc_chanXoaLe() {
        when(locationDatabasePort.countByParentId(LOCATION_ID)).thenReturn(2L);

        assertThatThrownBy(() -> locationService.deleteLocation(LOCATION_ID, HOSPITAL_ID))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("2 vị trí con");
        verify(locationDatabasePort, never()).softDeleteBatch(any(), any(), any());
        verify(locationDatabasePort, never()).deleteById(any());
    }

    @Test
    void viTriCuaVienKhac_khongXoaDuoc() {
        assertThatThrownBy(() -> locationService.deleteLocation(LOCATION_ID, 99L))
                .isInstanceOf(com.hospital.signage.domain.exception.HospitalScopeException.class);

        verify(locationDatabasePort, never()).deleteById(any());
    }

    // ── Xoá cả cây (khoa cùng các phòng) ───────────────────────────────────

    private static Location node(long id, Long parentId, com.hospital.signage.domain.enums.LocationType type, String name) {
        return Location.builder().id(id).parentId(parentId).type(type).name(name).hospitalId(HOSPITAL_ID).build();
    }

    /** Khoa 30 → Phòng 31, 32; Phòng 32 → (vị trí con lạ) 33. Ngoài cây: Khoa 40. */
    private Location seedTree() {
        var D = com.hospital.signage.domain.enums.LocationType.DEPARTMENT;
        var R = com.hospital.signage.domain.enums.LocationType.ROOM;
        Location khoa = node(30, 2L, D, "Khoa Nội");
        java.util.List<Location> all = java.util.List.of(khoa, node(31, 30L, R, "P101"), node(32, 30L, R, "P102"),
                node(33, 32L, R, "Góc P102"), node(40, 2L, D, "Khoa Ngoại"));
        when(locationDatabasePort.findById(30L)).thenReturn(Optional.of(khoa));
        lenient().when(locationDatabasePort.findAllByHospital(HOSPITAL_ID)).thenReturn(all);
        lenient().when(mapDatabasePort.findFloorByLocationId(any())).thenReturn(Optional.empty());
        return khoa;
    }

    @Test
    void xoaCaCay_chuyenCaCumVaoThungRac_khongDungViTriNgoaiCay() {
        seedTree();

        locationService.deleteLocationTree(30L, HOSPITAL_ID);

        // Cả cụm (khoa 30 + các phòng con 31, 32, 33) vào thùng rác trong MỘT batch để khôi
        // phục nguyên vẹn; vị trí ngoài cây (40) không bị đụng tới. KHÔNG xóa cứng.
        @SuppressWarnings("unchecked")
        org.mockito.ArgumentCaptor<List<Long>> idsCaptor = org.mockito.ArgumentCaptor.forClass(List.class);
        verify(locationDatabasePort).softDeleteBatch(idsCaptor.capture(), isNull(), any(UUID.class));
        assertThat(idsCaptor.getValue()).containsExactlyInAnyOrder(30L, 31L, 32L, 33L);
        verify(locationDatabasePort, never()).deleteById(any());
    }

    @Test
    void xemTruocXoa_demDungViTriCon() {
        seedTree();

        // Cây này có 2 biển (ở phòng 32) để kiểm assetCount trong preview.
        lenient().when(assetDatabasePort.countByLocationId(any())).thenReturn(0L);
        when(assetDatabasePort.countByLocationId(32L)).thenReturn(2L);

        var impact = locationService.getDeleteImpact(30L, HOSPITAL_ID);

        assertThat(impact.descendantCount()).isEqualTo(3);
        assertThat(impact.descendantsByType()).containsEntry("Phòng", 3);
        assertThat(impact.assetCount()).isEqualTo(2); // biển không chặn, chỉ báo số sẽ vào thùng rác
        assertThat(impact.blockers()).isEmpty();
        verify(locationDatabasePort, never()).deleteById(any());
    }

    @Test
    void xoaCaCay_conBienBao_cascadeCaBienVaoThungRac() {
        seedTree();
        lenient().when(assetDatabasePort.countByLocationId(any())).thenReturn(0L);
        when(assetDatabasePort.countByLocationId(33L)).thenReturn(2L);

        // Biển báo KHÔNG còn chặn xoá — cả cây + biển vào thùng rác cùng MỘT batch.
        locationService.deleteLocationTree(30L, HOSPITAL_ID);

        org.mockito.ArgumentCaptor<UUID> locBatch = org.mockito.ArgumentCaptor.forClass(UUID.class);
        org.mockito.ArgumentCaptor<UUID> assetBatch = org.mockito.ArgumentCaptor.forClass(UUID.class);
        @SuppressWarnings("unchecked")
        org.mockito.ArgumentCaptor<List<Long>> assetIds = org.mockito.ArgumentCaptor.forClass(List.class);
        verify(locationDatabasePort).softDeleteBatch(any(), isNull(), locBatch.capture());
        verify(assetDatabasePort).softDeleteByLocationIds(assetIds.capture(), isNull(), assetBatch.capture());
        // Biển được xoá theo đúng tập vị trí trong cây và dùng CÙNG batch với vị trí.
        assertThat(assetIds.getValue()).containsExactlyInAnyOrder(30L, 31L, 32L, 33L);
        assertThat(assetBatch.getValue()).isEqualTo(locBatch.getValue());
        verify(locationDatabasePort, never()).deleteById(any());
    }

    // Phase 1b: sơ đồ tầng trong cây KHÔNG còn chặn — cả cây + sơ đồ (kèm điểm/đường đi) vào
    // thùng rác cùng MỘT batch; preview chỉ báo số sơ đồ, blockers rỗng.
    @Test
    void xoaCaCay_conSoDoTang_cascadeVaoThungRac() {
        seedTree();
        when(mapDatabasePort.findFloorByLocationId(31L)).thenReturn(Optional.of(new MapFloor()));
        when(mapDatabasePort.findActiveFloorIdsByLocationIds(any())).thenReturn(List.of(7L));

        var impact = locationService.getDeleteImpact(30L, HOSPITAL_ID);
        assertThat(impact.blockers()).isEmpty();
        assertThat(impact.floorCount()).isEqualTo(1);

        locationService.deleteLocationTree(30L, HOSPITAL_ID);

        org.mockito.ArgumentCaptor<UUID> locBatch = org.mockito.ArgumentCaptor.forClass(UUID.class);
        org.mockito.ArgumentCaptor<UUID> floorBatch = org.mockito.ArgumentCaptor.forClass(UUID.class);
        verify(locationDatabasePort).softDeleteBatch(any(), isNull(), locBatch.capture());
        verify(mapDatabasePort).softDeleteFloorsCascade(eq(List.of(7L)), isNull(), floorBatch.capture());
        assertThat(floorBatch.getValue()).isEqualTo(locBatch.getValue());
        verify(mapGraphCache).invalidateAll();
        verify(locationDatabasePort, never()).deleteById(any());
    }

    @Test
    void xoaCaCay_vienKhac_biChan() {
        seedTree();

        assertThatThrownBy(() -> locationService.deleteLocationTree(30L, 99L))
                .isInstanceOf(com.hospital.signage.domain.exception.HospitalScopeException.class);
        verify(locationDatabasePort, never()).deleteById(any());
    }

    // ── Thùng rác: khôi phục cả cụm ─────────────────────────────────────────

    @Test
    void khoiPhucCum_chaDangHoatDong_thanhCong() {
        UUID batch = UUID.randomUUID();
        when(locationDatabasePort.findBatchRootParentId(batch)).thenReturn(2L);
        when(locationDatabasePort.countActiveById(2L)).thenReturn(1L);
        when(locationDatabasePort.restoreBatch(batch)).thenReturn(true);

        locationService.restoreLocationBatch(batch, HOSPITAL_ID);

        verify(locationDatabasePort).restoreBatch(batch);
        // Khôi phục cụm phải mang theo cả biển báo và sơ đồ tầng đã cascade vào thùng rác cùng cụm.
        verify(assetDatabasePort).restoreByBatch(batch);
        verify(mapDatabasePort).restoreFloorsByBatch(batch);
        verify(mapGraphCache).invalidateAll();
    }

    @Test
    void khoiPhucCum_gocCapCaoNhat_khongCanKiemCha() {
        UUID batch = UUID.randomUUID();
        when(locationDatabasePort.findBatchRootParentId(batch)).thenReturn(null); // gốc không có cha
        when(locationDatabasePort.restoreBatch(batch)).thenReturn(true);

        locationService.restoreLocationBatch(batch, HOSPITAL_ID);

        verify(locationDatabasePort).restoreBatch(batch);
        verify(locationDatabasePort, never()).countActiveById(any());
    }

    @Test
    void khoiPhucCum_chaConTrongThungRac_biChan() {
        UUID batch = UUID.randomUUID();
        when(locationDatabasePort.findBatchRootParentId(batch)).thenReturn(2L);
        when(locationDatabasePort.countActiveById(2L)).thenReturn(0L); // cha vẫn đang bị xóa mềm

        assertThatThrownBy(() -> locationService.restoreLocationBatch(batch, HOSPITAL_ID))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("vị trí cha");
        verify(locationDatabasePort, never()).restoreBatch(any());
    }

    @Test
    void khoiPhucCum_maTrung_baoXungDot() {
        UUID batch = UUID.randomUUID();
        when(locationDatabasePort.findBatchRootParentId(batch)).thenReturn(null);
        when(locationDatabasePort.restoreBatch(batch))
                .thenThrow(new org.springframework.dao.DataIntegrityViolationException("duplicate key"));

        assertThatThrownBy(() -> locationService.restoreLocationBatch(batch, HOSPITAL_ID))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("mã vị trí");
    }

    @Test
    void khoiPhucCum_khongCoGi_baoKhongTimThay() {
        UUID batch = UUID.randomUUID();
        when(locationDatabasePort.findBatchRootParentId(batch)).thenReturn(null);
        when(locationDatabasePort.restoreBatch(batch)).thenReturn(false);

        assertThatThrownBy(() -> locationService.restoreLocationBatch(batch, HOSPITAL_ID))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("thùng rác");
    }

    // Lỗi thật 18/11: "Tầng 4" vừa sửa nằm cuối bảng nên hiện lên ĐẦU danh sách.
    @Test
    void danhSachViTri_xepTheoTenHieuSo() {
        when(locationDatabasePort.findAllByHospital(HOSPITAL_ID)).thenReturn(java.util.List.of(
                loc(4L, 1L, "Tầng 4"), loc(1L, null, "Tòa B"), loc(2L, 1L, "Tầng 10"),
                loc(3L, 1L, "Tầng 2"), loc(5L, null, "Tòa A")));

        assertThat(locationService.getAllLocations(HOSPITAL_ID))
                .extracting(Location::getName)
                .containsExactly("Tầng 2", "Tầng 4", "Tầng 10", "Tòa A", "Tòa B");
    }

    @Test
    void cayViTri_xepGocVaConTheoTen() {
        when(locationDatabasePort.findAllByHospital(HOSPITAL_ID)).thenReturn(java.util.List.of(
                loc(1L, null, "Tòa 9 Tầng"), loc(9L, null, "Tòa 10 Tầng"),
                loc(4L, 1L, "Tầng 4"), loc(2L, 1L, "Tầng 1"), loc(3L, 1L, "Tầng 3")));

        var tree = locationService.getLocationTree(HOSPITAL_ID);

        assertThat(tree).extracting(n -> n.getName()).containsExactly("Tòa 9 Tầng", "Tòa 10 Tầng");
        assertThat(tree.get(0).getChildren()).extracting(n -> n.getName())
                .containsExactly("Tầng 1", "Tầng 3", "Tầng 4");
    }

    private static Location loc(Long id, Long parentId, String name) {
        return Location.builder().id(id).parentId(parentId).name(name)
                .locationCode("C" + id).hospitalId(HOSPITAL_ID).build();
    }
}
