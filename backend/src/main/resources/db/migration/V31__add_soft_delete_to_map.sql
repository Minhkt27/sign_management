-- V31: Thùng rác xóa mềm cho bản đồ (sơ đồ tầng / điểm / đường đi) — Phase 1b.
--
-- Giống V30 cho assets/locations: thêm deleted_at/deleted_by/delete_batch_id để xóa mềm,
-- giữ dữ liệu 14 ngày rồi job dọn tự xóa hẳn (kèm xóa ảnh sơ đồ trên MinIO).
--
-- Xóa sơ đồ sẽ cascade sang nodes/edges của nó trong cùng một batch. Xóa cây vị trí
-- (LocationService) cũng cascade các sơ đồ gắn với vị trí đó theo batch của vị trí.
-- deleteNode/deleteEdge lẻ vẫn xóa cứng (thao tác sửa bản đồ, không vào thùng rác).

ALTER TABLE map_floors ADD COLUMN deleted_at      TIMESTAMPTZ;
ALTER TABLE map_floors ADD COLUMN deleted_by      BIGINT;
ALTER TABLE map_floors ADD COLUMN delete_batch_id UUID;

ALTER TABLE map_nodes ADD COLUMN deleted_at      TIMESTAMPTZ;
ALTER TABLE map_nodes ADD COLUMN deleted_by      BIGINT;
ALTER TABLE map_nodes ADD COLUMN delete_batch_id UUID;

ALTER TABLE map_edges ADD COLUMN deleted_at      TIMESTAMPTZ;
ALTER TABLE map_edges ADD COLUMN deleted_by      BIGINT;
ALTER TABLE map_edges ADD COLUMN delete_batch_id UUID;

-- ── Unique chỉ áp cho bản ĐANG hoạt động ─────────────────────────────────────
-- Cho phép một sơ đồ đã xóa mềm và một sơ đồ mới cùng location_id / campus cùng tồn tại.

-- V7 tạo: CREATE UNIQUE INDEX uq_map_floors_location ON map_floors(location_id) WHERE location_id IS NOT NULL;
DROP INDEX IF EXISTS uq_map_floors_location;
CREATE UNIQUE INDEX uq_map_floors_location_active
    ON map_floors (location_id)
    WHERE location_id IS NOT NULL AND deleted_at IS NULL;

-- V19 tạo: CREATE UNIQUE INDEX uq_map_floors_campus ON map_floors(hospital_id, is_campus) WHERE is_campus = TRUE;
-- (cách ly theo viện — mỗi viện chỉ một sơ đồ tổng thể). Giữ nguyên cột hospital_id.
DROP INDEX IF EXISTS uq_map_floors_campus;
CREATE UNIQUE INDEX uq_map_floors_campus
    ON map_floors (hospital_id, is_campus)
    WHERE is_campus = TRUE AND deleted_at IS NULL;

-- uq_map_edges là CONSTRAINT (V1/V2), không phải index — đổi sang partial index.
ALTER TABLE map_edges DROP CONSTRAINT IF EXISTS uq_map_edges;
CREATE UNIQUE INDEX uq_map_edges_active
    ON map_edges (node_from_id, node_to_id)
    WHERE deleted_at IS NULL;

-- ── Index phục vụ liệt kê thùng rác / job dọn ────────────────────────────────
CREATE INDEX idx_map_floors_deleted_at   ON map_floors (deleted_at)      WHERE deleted_at IS NOT NULL;
CREATE INDEX idx_map_floors_delete_batch ON map_floors (delete_batch_id) WHERE delete_batch_id IS NOT NULL;
CREATE INDEX idx_map_nodes_delete_batch  ON map_nodes  (delete_batch_id) WHERE delete_batch_id IS NOT NULL;
CREATE INDEX idx_map_edges_delete_batch  ON map_edges  (delete_batch_id) WHERE delete_batch_id IS NOT NULL;
