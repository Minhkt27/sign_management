-- Thùng rác (xóa mềm) cho assets và locations — Bước 1a của lộ trình an toàn dữ liệu.
-- Thay vì xóa cứng, các bản ghi được đánh dấu deleted_at và biến mất khỏi mọi màn hình
-- thường (lọc qua @SQLRestriction ở entity). Admin viện tự khôi phục trong hạn; một tác vụ
-- nền dọn vĩnh viễn (và xóa ảnh MinIO) sau khi quá hạn (xem SoftDeletePurgeJob).
--
--   deleted_at      thời điểm xóa mềm; NULL = đang hoạt động
--   deleted_by      user id người xóa (để hiển thị trong thùng rác)
--   delete_batch_id gom một thao tác "xóa cây vị trí" thành một cụm để khôi phục nguyên vẹn

ALTER TABLE assets
    ADD COLUMN deleted_at      TIMESTAMPTZ,
    ADD COLUMN deleted_by      BIGINT,
    ADD COLUMN delete_batch_id UUID;

ALTER TABLE locations
    ADD COLUMN deleted_at      TIMESTAMPTZ,
    ADD COLUMN deleted_by      BIGINT,
    ADD COLUMN delete_batch_id UUID;

-- Unique theo mã giờ CHỈ áp cho bản đang hoạt động: một bản đã nằm thùng rác và một bản mới
-- cùng mã được phép cùng tồn tại. Khi khôi phục, nếu mã đã bị dùng lại thì chính index này
-- chặn (ứng dụng bắt lỗi và báo rõ cho người dùng).
ALTER TABLE assets    DROP CONSTRAINT IF EXISTS uk_assets_hospital_code;
ALTER TABLE locations DROP CONSTRAINT IF EXISTS uk_locations_hospital_code;

CREATE UNIQUE INDEX uk_assets_hospital_code_active
    ON assets (hospital_id, asset_code) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX uk_locations_hospital_code_active
    ON locations (hospital_id, location_code) WHERE deleted_at IS NULL;

-- Tăng tốc liệt kê thùng rác và job dọn theo hạn (chỉ đánh index dòng đã xóa cho gọn).
CREATE INDEX idx_assets_deleted_at    ON assets (deleted_at)    WHERE deleted_at IS NOT NULL;
CREATE INDEX idx_locations_deleted_at ON locations (deleted_at) WHERE deleted_at IS NOT NULL;
