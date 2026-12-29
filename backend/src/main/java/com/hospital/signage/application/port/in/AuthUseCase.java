package com.hospital.signage.application.port.in;

import com.hospital.signage.domain.model.User;

public interface AuthUseCase {

    LoginResult login(LoginCommand command);

    RefreshResult refreshToken(String refreshToken);

    void logout(String username);

    /**
     * clientIp dùng để đếm số lần thất bại theo IP (chống password spraying); có thể null.
     * totpCode là mã bảo mật 2 lớp (6 số TOTP hoặc mã khôi phục); null ở lần gửi đầu — nếu tài
     * khoản có bật 2FA, server trả {@link LoginResult#twoFactorRequired} để client hỏi mã rồi gửi lại.
     */
    record LoginCommand(String username, String password, String clientIp, String totpCode) {
        public LoginCommand(String username, String password, String clientIp) {
            this(username, password, clientIp, null);
        }
    }

    record LoginResult(String token, String refreshToken, User user, boolean twoFactorRequired) {
        public LoginResult(String token, String refreshToken, User user) {
            this(token, refreshToken, user, false);
        }

        /** Mật khẩu đúng nhưng tài khoản bật 2FA và chưa gửi mã: chưa cấp token, client cần hỏi mã. */
        public static LoginResult needTwoFactor() {
            return new LoginResult(null, null, null, true);
        }
    }

    record RefreshResult(String token, String refreshToken) {}
}
