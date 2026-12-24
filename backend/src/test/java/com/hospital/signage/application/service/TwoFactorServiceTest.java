package com.hospital.signage.application.service;

import com.hospital.signage.application.port.out.UserDatabasePort;
import com.hospital.signage.domain.model.User;
import com.warrenstrange.googleauth.GoogleAuthenticator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class TwoFactorServiceTest {

    @Mock
    private UserDatabasePort userDatabasePort;

    private TwoFactorService service;
    private final GoogleAuthenticator refAuth = new GoogleAuthenticator();
    private User user;

    @BeforeEach
    void setUp() {
        service = new TwoFactorService(userDatabasePort);
        user = User.builder().id(1L).username("admin").build();
        when(userDatabasePort.findByUsername("admin")).thenReturn(Optional.of(user));
        when(userDatabasePort.save(user)).thenReturn(user);
    }

    private String validCodeFor(String secret) {
        return String.format("%06d", refAuth.getTotpPassword(secret));
    }

    @Test
    void setup_generatesSecretAndOtpAuthUrl_butNotEnabledYet() {
        TwoFactorService.SetupResult r = service.setup("admin");

        assertThat(r.secret()).isNotBlank();
        assertThat(r.otpAuthUrl()).startsWith("otpauth://totp/").contains("issuer=Signage");
        assertThat(user.getTotpSecret()).isEqualTo(r.secret());
        assertThat(user.getTotpEnabled()).isFalse();
    }

    @Test
    void enable_withValidCode_enablesAndReturnsEightRecoveryCodes() {
        String secret = service.setup("admin").secret();

        List<String> recovery = service.enable("admin", validCodeFor(secret));

        assertThat(user.getTotpEnabled()).isTrue();
        assertThat(recovery).hasSize(8);
        // Mã trả về là bản gốc; trong user chỉ lưu bản băm (khác bản gốc).
        assertThat(user.getTotpRecoveryCodes()).hasSize(8).doesNotContainAnyElementsOf(recovery);
    }

    @Test
    void enable_withWrongCode_throwsAndStaysDisabled() {
        service.setup("admin");

        assertThatThrownBy(() -> service.enable("admin", "000000"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(user.getTotpEnabled()).isFalse();
    }

    @Test
    void verifyForLogin_withValidTotp_returnsTrue() {
        String secret = service.setup("admin").secret();
        service.enable("admin", validCodeFor(secret));

        assertThat(service.verifyForLogin(user, validCodeFor(secret))).isTrue();
    }

    @Test
    void verifyForLogin_withRecoveryCode_worksOnceThenConsumed() {
        String secret = service.setup("admin").secret();
        List<String> recovery = service.enable("admin", validCodeFor(secret));
        String oneCode = recovery.get(0);

        assertThat(service.verifyForLogin(user, oneCode)).isTrue();   // lần đầu: đúng
        assertThat(service.verifyForLogin(user, oneCode)).isFalse();  // dùng lại: hỏng
        assertThat(user.getTotpRecoveryCodes()).hasSize(7);
    }

    @Test
    void disable_withValidCode_clearsEverything() {
        String secret = service.setup("admin").secret();
        service.enable("admin", validCodeFor(secret));

        service.disable("admin", validCodeFor(secret));

        assertThat(user.getTotpEnabled()).isFalse();
        assertThat(user.getTotpSecret()).isNull();
        assertThat(user.getTotpRecoveryCodes()).isEmpty();
    }
}
