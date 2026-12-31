package com.hospital.signage.adapter.out.persistence.adapter;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Kiểm thử sắp tô-pô cây vị trí khi khôi phục (phần không cần DB). */
class JdbcTenantRestoreAdapterTest {

    private final ObjectMapper mapper = new ObjectMapper();

    private int indexOfId(List<String> ordered, long id) {
        for (int i = 0; i < ordered.size(); i++) {
            if (ordered.get(i).contains("\"id\":" + id + ",") || ordered.get(i).contains("\"id\":" + id + "}")) {
                return i;
            }
        }
        return -1;
    }

    @Test
    void topoSort_chaLuonDungTruocCon_duInputDaoLon() {
        // Input cố tình để con trước cha: 3(cha=1), 2(cha=1), 1(gốc).
        List<String> rows = List.of(
                "{\"id\":3,\"parent_id\":1,\"name\":\"Phòng\"}",
                "{\"id\":2,\"parent_id\":1,\"name\":\"Tầng\"}",
                "{\"id\":1,\"parent_id\":null,\"name\":\"Tòa\"}");

        List<String> ordered = JdbcTenantRestoreAdapter.topoSortLocations(rows, mapper);

        assertThat(ordered).hasSize(3);
        assertThat(indexOfId(ordered, 1)).isLessThan(indexOfId(ordered, 2));
        assertThat(indexOfId(ordered, 1)).isLessThan(indexOfId(ordered, 3));
    }

    @Test
    void topoSort_chaTroRaNgoaiLo_coiNhuDaCoSan() {
        // parent_id=99 không có trong lô → coi như cha đã tồn tại sẵn, chèn ngay.
        List<String> rows = List.of("{\"id\":5,\"parent_id\":99,\"name\":\"Nhánh\"}");

        List<String> ordered = JdbcTenantRestoreAdapter.topoSortLocations(rows, mapper);

        assertThat(ordered).hasSize(1);
    }

    @Test
    void topoSort_chuoiNhieuCap_giuThuTuCon() {
        List<String> rows = List.of(
                "{\"id\":4,\"parent_id\":3}",
                "{\"id\":3,\"parent_id\":2}",
                "{\"id\":2,\"parent_id\":1}",
                "{\"id\":1,\"parent_id\":null}");

        List<String> ordered = JdbcTenantRestoreAdapter.topoSortLocations(rows, mapper);

        assertThat(indexOfId(ordered, 1)).isLessThan(indexOfId(ordered, 2));
        assertThat(indexOfId(ordered, 2)).isLessThan(indexOfId(ordered, 3));
        assertThat(indexOfId(ordered, 3)).isLessThan(indexOfId(ordered, 4));
    }

    @Test
    void topoSort_chuTrinh_nemLoi() {
        // 1↔2 tự tham chiếu vòng → không thể sắp.
        List<String> rows = List.of(
                "{\"id\":1,\"parent_id\":2}",
                "{\"id\":2,\"parent_id\":1}");

        assertThatThrownBy(() -> JdbcTenantRestoreAdapter.topoSortLocations(rows, mapper))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("chu trình");
    }

    @Test
    void topoSort_rong_traVeRong() {
        assertThat(JdbcTenantRestoreAdapter.topoSortLocations(List.of(), mapper)).isEmpty();
    }
}
