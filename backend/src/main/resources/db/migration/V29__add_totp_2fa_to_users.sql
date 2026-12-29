-- V29: Bảo mật 2 lớp (2FA) kiểu TOTP cho tài khoản.
--
-- Tự nguyện: mỗi admin tự quyết bật. Khi bật, lúc đăng nhập phải nhập thêm mã 6 số do ứng
-- dụng Google Authenticator sinh ra. Dù mật khẩu bị lộ, kẻ xấu không cầm điện thoại thì không
-- qua được bước này.
--
-- Ba cột, đều trong bảng users nên tự nằm dưới chính sách RLS sẵn có của bảng:
--   totp_secret         khóa bí mật (Base32) chia sẻ với app; NULL = chưa thiết lập.
--   totp_enabled        đã bật thật chưa (chỉ true sau khi người dùng xác nhận bằng một mã đúng).
--                       Có secret nhưng enabled=false = đang thiết lập dở, login KHÔNG đòi 2FA.
--   totp_recovery_codes danh sách mã khôi phục (đã BĂM, không lưu bản gốc) dùng khi mất điện
--                       thoại; mỗi mã dùng một lần rồi bị xóa khỏi danh sách.

ALTER TABLE users ADD COLUMN totp_secret VARCHAR(64);
ALTER TABLE users ADD COLUMN totp_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN totp_recovery_codes JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Tài khoản đang chạy không bị ảnh hưởng: mặc định chưa bật 2FA, đăng nhập y như cũ.
