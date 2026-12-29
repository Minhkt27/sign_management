package com.hospital.signage.application.port.out;

import java.time.Instant;
import java.util.UUID;

/** Một biển báo trong thùng rác. */
public record AssetTrashItem(UUID id, String code, String name, Instant deletedAt, Long deletedBy) {
}
