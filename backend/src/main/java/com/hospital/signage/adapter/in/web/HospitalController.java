package com.hospital.signage.adapter.in.web;

import com.hospital.signage.application.port.in.HospitalUseCase;
import com.hospital.signage.domain.model.Hospital;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Bệnh viện")
@RestController
@RequestMapping("/api/hospitals")
@RequiredArgsConstructor
public class HospitalController {

    private final HospitalUseCase hospitalUseCase;

    @Operation(summary = "Danh sách tất cả bệnh viện (công khai, trường rút gọn)")
    @GetMapping
    public ResponseEntity<List<HospitalPublicView>> getAllHospitals() {
        List<HospitalPublicView> list = hospitalUseCase.getAllHospitals().stream()
                .map(HospitalPublicView::from)
                .toList();
        return ResponseEntity.ok(list);
    }

    @Operation(summary = "Danh sách bệnh viện (phân trang)")
    @GetMapping("/page")
    @PreAuthorize("hasAuthority('HOSPITAL_MANAGE')")
    public ResponseEntity<PagedResponse<Hospital>> getHospitalsPage(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "") String search) {
        var result = hospitalUseCase.getHospitalsPage(Math.max(0, page), Math.min(Math.max(1, size), 100), search);
        return ResponseEntity.ok(PagedResponse.from(result));
    }

    @Operation(summary = "Chi tiết bệnh viện theo ID (công khai, trường rút gọn)")
    @GetMapping("/{id}")
    public ResponseEntity<HospitalPublicView> getHospitalById(@PathVariable Long id) {
        return hospitalUseCase.getHospitalById(id)
                .map(HospitalPublicView::from)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @Operation(summary = "Tìm bệnh viện gần nhất (công khai, trường rút gọn)")
    @GetMapping("/nearby")
    public ResponseEntity<HospitalPublicView> getNearbyHospital(
            @RequestParam Double lat,
            @RequestParam Double lng) {
        return hospitalUseCase.getNearbyHospital(lat, lng)
                .map(HospitalPublicView::from)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.noContent().build());
    }

    @Operation(summary = "Tạo bệnh viện mới")
    @PreAuthorize("hasAuthority('HOSPITAL_MANAGE')")
    @PostMapping
    public ResponseEntity<Hospital> createHospital(@Valid @RequestBody HospitalRequest req) {
        Hospital hospital = Hospital.builder()
                .name(req.name())
                .shortCode(req.shortCode())
                .address(req.address())
                .phone(req.phone())
                .email(req.email())
                .latitude(req.latitude())
                .longitude(req.longitude())
                .gpsRadiusM(req.gpsRadiusM() == null ? 300 : req.gpsRadiusM())
                .logoUrl(req.logoUrl())
                .active(req.active() == null ? Boolean.TRUE : req.active())
                .build();
        return ResponseEntity.ok(hospitalUseCase.createHospital(hospital));
    }

    @Operation(summary = "Cập nhật bệnh viện")
    @PreAuthorize("hasAuthority('HOSPITAL_MANAGE')")
    @PutMapping("/{id}")
    public ResponseEntity<Hospital> updateHospital(@PathVariable Long id, @Valid @RequestBody HospitalRequest req) {
        Hospital hospital = Hospital.builder()
                .name(req.name())
                .shortCode(req.shortCode())
                .address(req.address())
                .phone(req.phone())
                .email(req.email())
                .latitude(req.latitude())
                .longitude(req.longitude())
                .gpsRadiusM(req.gpsRadiusM() == null ? 300 : req.gpsRadiusM())
                .logoUrl(req.logoUrl())
                .active(req.active() == null ? Boolean.TRUE : req.active())
                .build();
        return ResponseEntity.ok(hospitalUseCase.updateHospital(id, hospital));
    }

    @Operation(summary = "Xóa bệnh viện")
    @PreAuthorize("hasAuthority('HOSPITAL_MANAGE')")
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteHospital(@PathVariable Long id) {
        hospitalUseCase.deleteHospital(id);
        return ResponseEntity.ok().build();
    }

    /**
     * Dữ liệu viện trả cho các endpoint CÔNG KHAI (không đăng nhập): chỉ các trường mà trang
     * chọn viện, dò GPS và wayfinding cần. KHÔNG kèm phone/email/createdAt — tránh lộ danh bạ
     * liên hệ của mọi viện cho người lạ (dùng để spam/quấy rầy). Giữ address vì nó vốn là
     * thông tin công khai (tra được trên bản đồ) và trang chọn viện cần để phân biệt các cơ sở.
     * Trang quản trị cần đủ trường thì gọi /api/hospitals/page (yêu cầu quyền HOSPITAL_MANAGE),
     * vẫn trả nguyên {@link Hospital}.
     */
    public record HospitalPublicView(
            Long id,
            String name,
            String shortCode,
            String address,
            Double latitude,
            Double longitude,
            Integer gpsRadiusM,
            String logoUrl,
            Boolean active
    ) {
        static HospitalPublicView from(Hospital h) {
            return new HospitalPublicView(h.getId(), h.getName(), h.getShortCode(), h.getAddress(),
                    h.getLatitude(), h.getLongitude(), h.getGpsRadiusM(), h.getLogoUrl(), h.getActive());
        }
    }

    public record HospitalRequest(
            @NotBlank @Size(max = 255) String name,
            // Không @NotBlank — khi tạo mới để trống sẽ được HospitalService tự sinh mã từ tên.
            // Khi cập nhật, HospitalService tự yêu cầu phải có giá trị.
            @Size(max = 50) String shortCode,
            @Size(max = 500) String address,
            @Size(max = 50) String phone,
            @Size(max = 255) String email,
            Double latitude,
            Double longitude,
            Integer gpsRadiusM,
            @Size(max = 500) String logoUrl,
            Boolean active
    ) {}
}
