package com.hospital.signage.adapter.in.web;

import com.hospital.signage.application.service.TwoFactorService;
import com.hospital.signage.domain.model.User;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Bật/tắt bảo mật 2 lớp cho CHÍNH tài khoản đang đăng nhập. Tự nguyện, mở cho mọi admin.
 * Các endpoint này nằm dưới /api/** nên đã yêu cầu đăng nhập (SecurityConfig).
 */
@Tag(name = "Bảo mật 2 lớp")
@RestController
@RequestMapping("/api/auth/2fa")
@RequiredArgsConstructor
public class TwoFactorController {

    private final TwoFactorService twoFactorService;

    @Operation(summary = "Bước 1: sinh khóa bí mật, trả URL QR (chưa bật)")
    @PostMapping("/setup")
    public ResponseEntity<SetupResponse> setup() {
        TwoFactorService.SetupResult r = twoFactorService.setup(currentUsername());
        return ResponseEntity.ok(new SetupResponse(r.secret(), r.otpAuthUrl()));
    }

    @Operation(summary = "Bước 2: xác nhận một mã đúng rồi bật; trả mã khôi phục (hiện một lần)")
    @PostMapping("/enable")
    public ResponseEntity<EnableResponse> enable(@Valid @RequestBody CodeRequest request) {
        List<String> recoveryCodes = twoFactorService.enable(currentUsername(), request.code());
        return ResponseEntity.ok(new EnableResponse(recoveryCodes));
    }

    @Operation(summary = "Tắt bảo mật 2 lớp (phải nhập một mã hợp lệ)")
    @PostMapping("/disable")
    public ResponseEntity<Void> disable(@Valid @RequestBody CodeRequest request) {
        twoFactorService.disable(currentUsername(), request.code());
        return ResponseEntity.ok().build();
    }

    private String currentUsername() {
        Object principal = SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        if (principal instanceof User user) {
            return user.getUsername();
        }
        throw new IllegalStateException("Không xác định được tài khoản đang đăng nhập.");
    }

    public record CodeRequest(@NotBlank @Size(max = 20) String code) {}

    public record SetupResponse(String secret, String otpAuthUrl) {}

    public record EnableResponse(List<String> recoveryCodes) {}
}
