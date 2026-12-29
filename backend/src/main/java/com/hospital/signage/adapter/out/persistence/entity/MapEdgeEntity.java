package com.hospital.signage.adapter.out.persistence.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.SQLRestriction;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "map_edges", indexes = {
        @Index(name = "idx_map_edges_from", columnList = "node_from_id"),
        @Index(name = "idx_map_edges_to",   columnList = "node_to_id")
})
@SQLRestriction("deleted_at IS NULL")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class MapEdgeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "node_from_id", nullable = false)
    private Long nodeFromId;

    @Column(name = "node_to_id", nullable = false)
    private Long nodeToId;

    @Column(nullable = false)
    private double weight;

    @Builder.Default
    @Column(nullable = false)
    private boolean bidirectional = true;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "deleted_by")
    private Long deletedBy;

    @Column(name = "delete_batch_id")
    private UUID deleteBatchId;
}
