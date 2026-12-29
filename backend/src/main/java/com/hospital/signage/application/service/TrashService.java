package com.hospital.signage.application.service;

import com.hospital.signage.application.port.in.AssetUseCase;
import com.hospital.signage.application.port.in.LocationUseCase;
import com.hospital.signage.application.port.in.TrashUseCase;
import com.hospital.signage.application.port.out.UserDatabasePort;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Gộp thùng rác của biển báo và vị trí thành một danh sách cho trang "Thùng rác", đồng thời
 * đổi id người xóa sang tên để hiển thị và tính hạn tự dọn (deletedAt + retention).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class TrashService implements TrashUseCase {

    private final AssetUseCase assetUseCase;
    private final LocationUseCase locationUseCase;
    private final UserDatabasePort userDatabasePort;

    @Value("${app.trash-retention-days:14}")
    private int retentionDays;

    @Override
    public TrashContents getTrash(Long hospitalId) {
        var assetItems = assetUseCase.getAssetTrash(hospitalId);
        var locationItems = locationUseCase.getLocationTrash(hospitalId);

        Map<Long, String> nameCache = new HashMap<>();
        Duration retention = Duration.ofDays(retentionDays);

        List<AssetTrashView> assets = assetItems.stream()
                .map(a -> new AssetTrashView(a.id(), a.code(), a.name(), a.deletedAt(),
                        resolveName(a.deletedBy(), nameCache), purgeAt(a.deletedAt(), retention)))
                .collect(Collectors.toList());

        List<LocationTrashView> locations = locationItems.stream()
                .map(l -> new LocationTrashView(l.batchId(), l.rootName(), l.rootCode(), l.itemCount(),
                        (int) assetUseCase.countAssetsInBatch(l.batchId()),
                        l.deletedAt(), resolveName(l.deletedBy(), nameCache), purgeAt(l.deletedAt(), retention)))
                .collect(Collectors.toList());

        return new TrashContents(assets, locations);
    }

    private Instant purgeAt(Instant deletedAt, Duration retention) {
        return deletedAt == null ? null : deletedAt.plus(retention);
    }

    private String resolveName(Long userId, Map<Long, String> cache) {
        if (userId == null) return null;
        return cache.computeIfAbsent(userId, id -> userDatabasePort.findById(id)
                .map(u -> u.getFullName() != null && !u.getFullName().isBlank() ? u.getFullName() : u.getUsername())
                .orElse(null));
    }
}
