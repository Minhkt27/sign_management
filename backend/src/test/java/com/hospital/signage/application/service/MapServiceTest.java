package com.hospital.signage.application.service;

import com.hospital.signage.application.port.out.AssetDatabasePort;
import com.hospital.signage.application.port.out.LocationDatabasePort;
import com.hospital.signage.application.port.out.MapDatabasePort;
import com.hospital.signage.domain.model.MapFloor;
import com.hospital.signage.domain.model.MapNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Tập trung vào phần cách ly bệnh viện và vòng đời cache — những chỗ đã từng có lỗi.
 * Thuật toán tìm đường (Dijkstra, ghép đoạn liên tòa) chưa nằm trong phạm vi bộ test này.
 */
@ExtendWith(MockitoExtension.class)
class MapServiceTest {

    @Mock private MapDatabasePort mapDatabasePort;
    @Mock private LocationDatabasePort locationDatabasePort;
    @Mock private AssetDatabasePort assetDatabasePort;
    @Mock private MapGraphCache mapGraphCache;

    @InjectMocks private MapService mapService;

    private static final Long VIEN_A = 1L;
    private static final Long VIEN_B = 2L;

    private MapFloor floorVienA;
    private MapNode nodeVienA;

    @BeforeEach
    void setUp() {
        floorVienA = MapFloor.builder().id(10L).locationId(100L).hospitalId(VIEN_A)
                .imageUrl("a.png").imgWidth(800).imgHeight(600).build();
        nodeVienA = MapNode.builder().id(1000L).floorId(10L).x(0.5).y(0.5).build();

        lenient().when(mapDatabasePort.findFloorById(10L)).thenReturn(Optional.of(floorVienA));
    }

    // ── Cách ly bệnh viện ──────────────────────────────────────────────────

    @Test
    void soDoTangCuaVienKhac_khongDocDuoc() {
        assertThatThrownBy(() -> mapService.getFloorData(10L, VIEN_B))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void soDoTangCuaChinhVien_docDuoc() {
        when(mapDatabasePort.findNodesByFloorId(10L)).thenReturn(java.util.List.of(nodeVienA));
        when(mapDatabasePort.findEdgesByFloorId(10L)).thenReturn(java.util.List.of());

        var data = mapService.getFloorData(10L, VIEN_A);

        assertThat(data.floor().getId()).isEqualTo(10L);
    }

    // hospitalId null nghĩa là SUPER_ADMIN — không giới hạn viện nào.
    @Test
    void superAdmin_docDuocSoDoMoiVien() {
        when(mapDatabasePort.findNodesByFloorId(10L)).thenReturn(java.util.List.of());
        when(mapDatabasePort.findEdgesByFloorId(10L)).thenReturn(java.util.List.of());

        var data = mapService.getFloorData(10L, null);

        assertThat(data.floor().getHospitalId()).isEqualTo(VIEN_A);
    }

    @Test
    void timSoDoTheoViTri_locTheoVien() {
        when(mapDatabasePort.findFloorByLocationId(100L)).thenReturn(Optional.of(floorVienA));

        assertThat(mapService.getFloorByLocationId(100L, VIEN_A)).isPresent();
        assertThat(mapService.getFloorByLocationId(100L, VIEN_B))
                .as("viện khác không được thấy sơ đồ này")
                .isEmpty();
    }

    @Test
    void timNodeTheoViTri_locTheoVien() {
        when(mapDatabasePort.findNodeByLocationId(100L)).thenReturn(Optional.of(nodeVienA));

        assertThat(mapService.getNodeByLocationId(100L, VIEN_A)).isPresent();
        assertThat(mapService.getNodeByLocationId(100L, VIEN_B)).isEmpty();
    }

    @Test
    void timNodeTheoBienBao_locTheoVien() {
        UUID assetId = UUID.randomUUID();
        when(mapDatabasePort.findNodeByAssetId(assetId)).thenReturn(Optional.of(nodeVienA));

        assertThat(mapService.getNodeByAssetId(assetId, VIEN_A)).isPresent();
        assertThat(mapService.getNodeByAssetId(assetId, VIEN_B)).isEmpty();
    }

    @Test
    void suaSoDoCuaVienKhac_biTuChoi() {
        MapFloor thayDoi = MapFloor.builder().imageUrl("moi.png").imgWidth(1).imgHeight(1).build();

        assertThatThrownBy(() -> mapService.updateFloor(10L, thayDoi, VIEN_B))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void doiTieuDeSoDoCuaVienKhac_biTuChoi() {
        assertThatThrownBy(() -> mapService.updateFloorTitle(10L, "Khoa Sản", VIEN_B))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // ── Tiêu đề hiển thị của sơ đồ tầng ────────────────────────────────────

    @Test
    void doiTieuDe_catDauCachThua() {
        when(mapDatabasePort.saveFloor(floorVienA)).thenReturn(floorVienA);

        MapFloor saved = mapService.updateFloorTitle(10L, "  Khoa CĐHA & TDCN  ", VIEN_A);

        assertThat(saved.getTitle()).isEqualTo("Khoa CĐHA & TDCN");
    }

    @Test
    void xoaTrangTieuDe_quayVeDungTenTang() {
        floorVienA.setTitle("Khoa cũ");
        when(mapDatabasePort.saveFloor(floorVienA)).thenReturn(floorVienA);

        assertThat(mapService.updateFloorTitle(10L, "   ", VIEN_A).getTitle()).isNull();
    }

    @Test
    void doiTieuDe_khongDungToiAnhSoDo() {
        when(mapDatabasePort.saveFloor(floorVienA)).thenReturn(floorVienA);

        MapFloor saved = mapService.updateFloorTitle(10L, "Khoa Sản", VIEN_A);

        assertThat(saved.getImageUrl()).isEqualTo("a.png");
        assertThat(saved.getImgWidth()).isEqualTo(800);
    }

    // ── Vòng đời cache đồ thị ──────────────────────────────────────────────

    // Phase 1b: xoá sơ đồ nay là XÓA MỀM (vào thùng rác) — sơ đồ + điểm + đường đi cùng một
    // batch. Vẫn phải làm mới cache: @SQLRestriction ẩn chúng khỏi truy vấn tìm đường, nhưng đồ
    // thị trong bộ nhớ vẫn giữ nên tìm đường tiếp tục dẫn qua tầng đã xoá nếu không invalidate.
    @Test
    void xoaSoDoTang_xoaMemCascade_vaXoaCacheDoThi() {
        mapService.deleteFloor(10L, VIEN_A);

        verify(mapDatabasePort).softDeleteFloorsCascade(eq(java.util.List.of(10L)), isNull(), any(UUID.class));
        verify(mapDatabasePort, org.mockito.Mockito.never()).deleteFloorById(any());
        verify(mapGraphCache).invalidateAll();
    }

    @Test
    void xoaNode_phaiXoaCacheDoThi() {
        when(mapDatabasePort.findNodeById(1000L)).thenReturn(Optional.of(nodeVienA));

        mapService.deleteNode(1000L, VIEN_A);

        verify(mapGraphCache).invalidateAll();
    }

    @Test
    void xoaSoDoCuaVienKhac_khongXoaVaKhongDungToiCache() {
        assertThatThrownBy(() -> mapService.deleteFloor(10L, VIEN_B))
                .isInstanceOf(IllegalArgumentException.class);

        verify(mapGraphCache, org.mockito.Mockito.never()).invalidateAll();
    }

    // ── Nối hai điểm ───────────────────────────────────────────────────────

    @Test
    void khongNoiHaiDiemThuocHaiBenhVienKhacNhau() {
        MapFloor floorVienB = MapFloor.builder().id(20L).hospitalId(VIEN_B)
                .imageUrl("b.png").imgWidth(800).imgHeight(600).build();
        MapNode nodeVienB = MapNode.builder().id(2000L).floorId(20L).x(0.1).y(0.1).build();

        when(mapDatabasePort.findNodeById(1000L)).thenReturn(Optional.of(nodeVienA));
        when(mapDatabasePort.findNodeById(2000L)).thenReturn(Optional.of(nodeVienB));
        when(mapDatabasePort.findFloorById(20L)).thenReturn(Optional.of(floorVienB));

        assertThatThrownBy(() -> mapService.createEdge(1000L, 2000L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("bệnh viện khác nhau");
    }
}
