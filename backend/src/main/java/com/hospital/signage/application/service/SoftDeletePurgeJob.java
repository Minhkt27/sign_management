package com.hospital.signage.application.service;

import com.hospital.signage.infrastructure.security.HospitalContext;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;

/**
 * Chạy định kỳ dọn vĩnh viễn các bản trong thùng rác đã quá hạn giữ. Chỉ lên lịch — toàn bộ
 * thao tác DB nằm ở {@link SoftDeleteMaintenance}. Dọn chạy dưới ngữ cảnh SYSTEM để quét mọi viện.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SoftDeletePurgeJob {

    private final SoftDeleteMaintenance maintenance;

    @Value("${app.trash-retention-days:14}")
    private int retentionDays;

    @Scheduled(cron = "${app.trash-purge-cron:0 30 3 * * *}", zone = "Asia/Ho_Chi_Minh")
    public void purge() {
        Instant cutoff = Instant.now().minus(Duration.ofDays(retentionDays));
        try {
            // runAsSystem đặt app.hospital_id='all' TRƯỚC khi transaction của maintenance mở kết
            // nối, nên DELETE quét được mọi viện. maintenance là bean khác → proxy @Transactional
            // mới có hiệu lực (gọi nội bộ cùng bean sẽ bị bỏ qua).
            SoftDeleteMaintenance.PurgeResult result =
                    HospitalContext.runAsSystem(() -> maintenance.purgeExpired(cutoff));
            if (!result.isEmpty()) {
                log.info("Dọn thùng rác: xóa vĩnh viễn {} biển báo, {} sơ đồ tầng, {} vị trí (quá {} ngày).",
                        result.assets(), result.floors(), result.locations(), retentionDays);
            }
        } catch (Exception e) {
            // Nuốt lỗi để scheduler không chết — lượt sau thử lại.
            log.error("Dọn thùng rác thất bại: {}", e.getMessage(), e);
        }
    }
}
