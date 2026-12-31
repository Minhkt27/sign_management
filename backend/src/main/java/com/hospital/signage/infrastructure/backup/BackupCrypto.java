package com.hospital.signage.infrastructure.backup;

import javax.crypto.Cipher;
import javax.crypto.CipherOutputStream;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;

/**
 * Mã hóa/giải mã gói sao lưu một viện bằng khóa dẫn từ passphrase do người dùng tự giữ.
 *
 * <p>Ứng dụng KHÔNG lưu passphrase hay khóa ở bất cứ đâu: người dùng nhập khi xuất, nhập lại khi
 * khôi phục. Mất passphrase là mất khả năng giải mã gói — đây là đánh đổi có chủ đích để không ai
 * (kể cả người vận hành server) đọc được gói nếu chỉ chiếm được tệp.
 *
 * <p>Thuật toán: PBKDF2-HMAC-SHA256 ({@value #PBKDF2_ITERATIONS} vòng) dẫn khóa AES-256 từ
 * passphrase + salt ngẫu nhiên; AES/GCM/NoPadding bảo đảm cả bí mật lẫn toàn vẹn (tag GCM). Sai
 * passphrase → tag không khớp → {@link javax.crypto.AEADBadTagException} khi giải mã.
 *
 * <p>Bố cục tệp: {@code MAGIC(7) | salt(16) | iv(12) | ciphertext+tag}. Luồng mã hóa dạng stream
 * (không nạp hết vào RAM); luồng giải mã nạp trọn ciphertext rồi {@code doFinal} một lần, vì
 * {@link javax.crypto.CipherInputStream} NUỐT lỗi tag GCM (lỗi đã biết của JDK) — không dùng được
 * để xác thực.
 */
public final class BackupCrypto {

    static final byte[] MAGIC = "SIGBAK1".getBytes(StandardCharsets.US_ASCII); // 7 bytes
    private static final int SALT_LENGTH = 16;
    private static final int IV_LENGTH = 12;
    private static final int KEY_BITS = 256;
    private static final int TAG_BITS = 128;
    private static final int PBKDF2_ITERATIONS = 210_000;
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";

    private static final SecureRandom RANDOM = new SecureRandom();

    private BackupCrypto() {
    }

    /**
     * Bọc {@code out} thành luồng mã hóa: ghi header (magic/salt/iv) ngay, rồi trả về
     * {@link OutputStream} mà mọi byte ghi vào sẽ được mã hóa. Bên gọi phải đóng luồng trả về
     * (ví dụ qua try-with-resources) để GCM ghi tag xác thực ở cuối.
     */
    public static OutputStream wrapEncrypt(char[] passphrase, OutputStream out)
            throws GeneralSecurityException, IOException {
        byte[] salt = randomBytes(SALT_LENGTH);
        byte[] iv = randomBytes(IV_LENGTH);
        SecretKey key = deriveKey(passphrase, salt);

        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));

        out.write(MAGIC);
        out.write(salt);
        out.write(iv);
        out.flush();
        return new CipherOutputStream(out, cipher);
    }

    /**
     * Giải mã toàn bộ {@code in} ra {@code out}. Ném {@link javax.crypto.AEADBadTagException} nếu
     * sai passphrase hoặc gói bị hỏng/giả mạo; ném {@link IllegalArgumentException} nếu không phải
     * gói sao lưu hợp lệ (sai magic/thiếu header).
     */
    public static void decrypt(char[] passphrase, InputStream in, OutputStream out)
            throws GeneralSecurityException, IOException {
        byte[] magic = in.readNBytes(MAGIC.length);
        if (!Arrays.equals(magic, MAGIC)) {
            throw new IllegalArgumentException("Không phải tệp sao lưu hợp lệ (sai định dạng).");
        }
        byte[] salt = in.readNBytes(SALT_LENGTH);
        byte[] iv = in.readNBytes(IV_LENGTH);
        if (salt.length != SALT_LENGTH || iv.length != IV_LENGTH) {
            throw new IllegalArgumentException("Tệp sao lưu hỏng (thiếu header).");
        }
        SecretKey key = deriveKey(passphrase, salt);

        Cipher cipher = Cipher.getInstance(TRANSFORMATION);
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));

        // Nạp trọn ciphertext rồi doFinal một lần — doFinal mới ném lỗi tag, CipherInputStream thì không.
        ByteArrayOutputStream cipherBuffer = new ByteArrayOutputStream();
        in.transferTo(cipherBuffer);
        byte[] plain = cipher.doFinal(cipherBuffer.toByteArray());
        out.write(plain);
        out.flush();
    }

    private static SecretKey deriveKey(char[] passphrase, byte[] salt) throws GeneralSecurityException {
        SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
        PBEKeySpec spec = new PBEKeySpec(passphrase, salt, PBKDF2_ITERATIONS, KEY_BITS);
        try {
            byte[] keyBytes = factory.generateSecret(spec).getEncoded();
            return new SecretKeySpec(keyBytes, "AES");
        } finally {
            spec.clearPassword();
        }
    }

    private static byte[] randomBytes(int length) {
        byte[] bytes = new byte[length];
        RANDOM.nextBytes(bytes);
        return bytes;
    }
}
