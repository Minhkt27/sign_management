package com.hospital.signage.adapter.out.persistence.entity;

import com.hospital.signage.domain.enums.AssetStatus;
import com.hospital.signage.domain.enums.Material;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.Column;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.FetchType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.EnumType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "assets", indexes = {
        @Index(name = "idx_assets_location_id",  columnList = "location_id"),
        @Index(name = "idx_assets_sign_type_id", columnList = "sign_type_id")
})
// Xóa mềm: mọi truy vấn JPQL/derived chỉ thấy bản đang hoạt động. Bản trong thùng rác chỉ
// truy cập được qua native query riêng (liệt kê/khôi phục/dọn). Unique (hospital_id,
// asset_code) do partial index uk_assets_hospital_code_active lo (xem V30).
@SQLRestriction("deleted_at IS NULL")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AssetEntity {

    @Id
    private UUID id;

    @Column(name = "asset_code", nullable = false)
    private String assetCode;

    @Column(name = "hospital_id", nullable = false)
    private Long hospitalId;

    private String name;

    private String description;

    @Column(name = "location_description")
    private String locationDescription;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "location_id")
    private LocationEntity location;

    @Column(name = "sign_type_id")
    private Long signTypeId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Material material;

    private String size;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private AssetStatus status;

    @Column(name = "installed_at")
    private Instant installedAt;

    @Column(name = "image_url", length = 500)
    private String imageUrl;

    private String supplier;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private Instant updatedAt;

    @Column(name = "created_by")
    private Long createdBy;

    // ── Xóa mềm (thùng rác) ── xem V30
    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private Long deletedBy;

    @Column(name = "delete_batch_id")
    private UUID deleteBatchId;
}
