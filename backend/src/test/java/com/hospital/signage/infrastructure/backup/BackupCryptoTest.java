package com.hospital.signage.infrastructure.backup;

import org.junit.jupiter.api.Test;

import javax.crypto.AEADBadTagException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BackupCryptoTest {

    private static final byte[] PLAINTEXT =
            "Dữ liệu viện cần bảo mật — ảnh, tài khoản, mật khẩu băm.".getBytes(StandardCharsets.UTF_8);

    private byte[] encrypt(char[] passphrase, byte[] plain) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (OutputStream enc = BackupCrypto.wrapEncrypt(passphrase, out)) {
            enc.write(plain);
        }
        return out.toByteArray();
    }

    @Test
    void machHoaRoiGiaiMa_dungPassphrase_traVeNguyenGoc() throws Exception {
        byte[] cipher = encrypt("passphrase-manh-123".toCharArray(), PLAINTEXT);

        ByteArrayOutputStream decrypted = new ByteArrayOutputStream();
        BackupCrypto.decrypt("passphrase-manh-123".toCharArray(),
                new ByteArrayInputStream(cipher), decrypted);

        assertThat(decrypted.toByteArray()).isEqualTo(PLAINTEXT);
    }

    @Test
    void ganThemMagicDauTep_vaKhongPhaiVanBanThuong() throws Exception {
        byte[] cipher = encrypt("passphrase-manh-123".toCharArray(), PLAINTEXT);

        // 7 byte đầu là magic "SIGBAK1"; phần còn lại không chứa nguyên văn plaintext.
        assertThat(new String(cipher, 0, 7, StandardCharsets.US_ASCII)).isEqualTo("SIGBAK1");
        assertThat(containsSequence(cipher, PLAINTEXT)).isFalse();
    }

    private static boolean containsSequence(byte[] haystack, byte[] needle) {
        outer:
        for (int i = 0; i + needle.length <= haystack.length; i++) {
            for (int j = 0; j < needle.length; j++) {
                if (haystack[i + j] != needle[j]) continue outer;
            }
            return true;
        }
        return false;
    }

    @Test
    void saiPassphrase_nemLoiTagKhongKhop() throws Exception {
        byte[] cipher = encrypt("passphrase-dung-123".toCharArray(), PLAINTEXT);

        assertThatThrownBy(() -> BackupCrypto.decrypt("passphrase-sai-9999".toCharArray(),
                new ByteArrayInputStream(cipher), new ByteArrayOutputStream()))
                .isInstanceOf(AEADBadTagException.class);
    }

    @Test
    void goiBiSuaDoi_nemLoiTagKhongKhop() throws Exception {
        byte[] cipher = encrypt("passphrase-manh-123".toCharArray(), PLAINTEXT);
        cipher[cipher.length - 1] ^= 0x01; // lật 1 bit cuối (trong vùng tag GCM)

        assertThatThrownBy(() -> BackupCrypto.decrypt("passphrase-manh-123".toCharArray(),
                new ByteArrayInputStream(cipher), new ByteArrayOutputStream()))
                .isInstanceOf(AEADBadTagException.class);
    }

    @Test
    void khongPhaiGoiSaoLuu_nemIllegalArgument() {
        byte[] rac = "day khong phai goi sao luu".getBytes(StandardCharsets.UTF_8);

        assertThatThrownBy(() -> BackupCrypto.decrypt("bat-ky-passphrase".toCharArray(),
                new ByteArrayInputStream(rac), new ByteArrayOutputStream()))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
