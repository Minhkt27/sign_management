package com.hospital.signage.application.service;

import com.hospital.signage.application.port.out.UserDatabasePort;
import com.hospital.signage.domain.model.User;
import com.warrenstrange.googleauth.GoogleAuthenticator;
import com.warrenstrange.googleauth.GoogleAuthenticatorKey;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;

/**
 * Bảo mật 2 lớp kiểu TOTP (Google Authenticator). Tự nguyện, mở cho mọi admin.
 *
 * <p>Luồng bật: {@link #setup} sinh khóa bí mật (lưu dạng "đang thiết lập", chưa bật) và trả URL
 * otpauth để frontend vẽ QR → người dùng quét QR, nhập một mã để chứng minh đã quét đúng →
 * {@link #enable} kiểm mã rồi mới thật sự bật, đồng thời trả về các mã khôi phục (chỉ hiện một lần).
 *
 * <p>Khóa bí mật và mã khôi phục được coi như mật khẩu: không bao giờ trả ra sau khi đã lưu
 * (mã khôi phục lưu dạng băm SHA-256). Đây cùng ranh giới tin cậy với password hash và JWT secret
 * — ai nắm được cả database thì mọi lớp ứng dụng đều vô nghĩa (xem [[project-tenant-data-sovereignty]]).
 */
@Service
@RequiredArgsConstructor
@Transactional
public class TwoFactorService {

    private static final String ISSUER = "Signage";
    private static final int RECOVERY_CODE_COUNT = 8;
    private static final int RECOVERY_CODE_LEN = 10;
    // Bảng chữ không gây nhầm lẫn khi đọc tay: bỏ 0/O/1/I.
    private static final char[] RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toCharArray();

    private final UserDatabasePort userDatabasePort;
    private final GoogleAuthenticator gAuth = new GoogleAuthenticator();
    private final SecureRandom random = new SecureRandom();

    public record SetupResult(String secret, String otpAuthUrl) {}

    /** Bước 1: sinh khóa bí mật mới, lưu ở trạng thái "đang thiết lập" (chưa bật). */
    public SetupResult setup(String username) {
        User user = requireUser(username);
        if (Boolean.TRUE.equals(user.getTotpEnabled())) {
            throw new IllegalStateException("Bảo mật 2 lớp đang bật. Hãy tắt trước khi thiết lập lại.");
        }
        GoogleAuthenticatorKey key = gAuth.createCredentials();
        String secret = key.getKey();
        user.setTotpSecret(secret);
        user.setTotpEnabled(false);
        userDatabasePort.save(user);
        return new SetupResult(secret, buildOtpAuthUrl(username, secret));
    }

    /** Bước 2: xác nhận một mã TOTP đúng rồi mới thật sự bật; trả về mã khôi phục (hiện một lần). */
    public List<String> enable(String username, String code) {
        User user = requireUser(username);
        if (user.getTotpSecret() == null) {
            throw new IllegalStateException("Chưa thiết lập bảo mật 2 lớp.");
        }
        if (Boolean.TRUE.equals(user.getTotpEnabled())) {
            throw new IllegalStateException("Bảo mật 2 lớp đã bật rồi.");
        }
        if (!verifyTotp(user.getTotpSecret(), code)) {
            throw new IllegalArgumentException("Mã không đúng. Hãy thử lại với mã đang hiện trên ứng dụng.");
        }
        List<String> plain = new ArrayList<>();
        List<String> hashes = new ArrayList<>();
        for (int i = 0; i < RECOVERY_CODE_COUNT; i++) {
            String c = randomRecoveryCode();
            plain.add(c);
            hashes.add(sha256(normalize(c)));
        }
        user.setTotpEnabled(true);
        user.setTotpRecoveryCodes(hashes);
        userDatabasePort.save(user);
        return plain;
    }

    /** Tắt 2FA — phải nhập một mã hợp lệ (TOTP hoặc mã khôi phục) để chứng minh đang cầm thiết bị. */
    public void disable(String username, String code) {
        User user = requireUser(username);
        if (!Boolean.TRUE.equals(user.getTotpEnabled())) {
            throw new IllegalStateException("Bảo mật 2 lớp chưa bật.");
        }
        if (!verifyForLogin(user, code)) {
            throw new IllegalArgumentException("Mã không đúng.");
        }
        user.setTotpSecret(null);
        user.setTotpEnabled(false);
        user.setTotpRecoveryCodes(new ArrayList<>());
        userDatabasePort.save(user);
    }

    /**
     * Kiểm mã lúc đăng nhập. Chấp nhận mã TOTP 6 số HOẶC một mã khôi phục (dùng một lần).
     * Nếu là mã khôi phục đúng thì XÓA nó khỏi danh sách (thay đổi {@code user} tại chỗ) —
     * phía gọi chịu trách nhiệm lưu {@code user} sau đó.
     */
    public boolean verifyForLogin(User user, String code) {
        if (code == null || code.isBlank()) {
            return false;
        }
        String trimmed = code.trim();
        if (trimmed.matches("\\d{6}")) {
            return verifyTotp(user.getTotpSecret(), trimmed);
        }
        // Mã khôi phục: so khớp bản băm rồi tiêu hủy mã đã dùng.
        String hash = sha256(normalize(trimmed));
        List<String> codes = user.getTotpRecoveryCodes();
        return codes != null && codes.remove(hash);
    }

    private boolean verifyTotp(String secret, String code) {
        if (secret == null || code == null || !code.trim().matches("\\d{6}")) {
            return false;
        }
        try {
            return gAuth.authorize(secret, Integer.parseInt(code.trim()));
        } catch (RuntimeException e) {
            return false;
        }
    }

    private User requireUser(String username) {
        return userDatabasePort.findByUsername(username)
                .orElseThrow(() -> new IllegalStateException("Không tìm thấy tài khoản."));
    }

    private String buildOtpAuthUrl(String account, String secret) {
        String label = enc(ISSUER + ":" + account);
        return "otpauth://totp/" + label
                + "?secret=" + enc(secret)
                + "&issuer=" + enc(ISSUER)
                + "&algorithm=SHA1&digits=6&period=30";
    }

    private String randomRecoveryCode() {
        StringBuilder sb = new StringBuilder(RECOVERY_CODE_LEN + 1);
        for (int i = 0; i < RECOVERY_CODE_LEN; i++) {
            if (i == RECOVERY_CODE_LEN / 2) {
                sb.append('-');
            }
            sb.append(RECOVERY_ALPHABET[random.nextInt(RECOVERY_ALPHABET.length)]);
        }
        return sb.toString();
    }

    /** Bỏ mọi ký tự không phải chữ/số và viết hoa, để mã khôi phục so khớp không phụ thuộc dấu gạch/khoảng trắng. */
    private String normalize(String code) {
        return code.replaceAll("[^A-Za-z0-9]", "").toUpperCase();
    }

    private String sha256(String s) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(d.length * 2);
            for (byte b : d) {
                sb.append(Character.forDigit((b >> 4) & 0xF, 16)).append(Character.forDigit(b & 0xF, 16));
            }
            return sb.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 không khả dụng", e);
        }
    }

    private String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20");
    }
}
