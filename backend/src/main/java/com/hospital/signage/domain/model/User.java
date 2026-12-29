package com.hospital.signage.domain.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class User {
    private Long id;
    private String username;
    @JsonIgnore
    private String password;
    private String fullName;
    private Long roleId;
    private Long hospitalId;
    private String phone;
    @Builder.Default
    private List<String> customPermissions = new ArrayList<>();
    private Boolean isActive;
    /** Bật sau khi tài khoản được cấp mật khẩu tạm; tắt khi người dùng tự đặt mật khẩu mới. */
    @Builder.Default
    private Boolean mustChangePassword = false;
    @JsonIgnore
    private String refreshToken;
    /** Khóa bí mật TOTP (Base32). Không lộ ra ngoài. */
    @JsonIgnore
    private String totpSecret;
    /** Đã bật 2FA thật chưa (có secret nhưng chưa xác nhận thì vẫn false). */
    @Builder.Default
    private Boolean totpEnabled = false;
    /** Mã khôi phục đã BĂM; mỗi mã dùng một lần. Không lộ ra ngoài. */
    @JsonIgnore
    @Builder.Default
    private List<String> totpRecoveryCodes = new ArrayList<>();
    private Instant createdAt;
    private Instant updatedAt;
}
