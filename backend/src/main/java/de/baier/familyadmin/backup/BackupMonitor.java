package de.baier.familyadmin.backup;

import de.baier.familyadmin.notification.NotificationService;
import de.baier.familyadmin.user.Role;
import de.baier.familyadmin.user.UserRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Optional;

/**
 * Alerts the admins when the Synology has not fetched a database backup for too long.
 * The Synology confirms every verified copy to the server (ops/backup/familyadmin-dump confirm), which
 * touches the status file mounted here. A backup that silently stops running went unnoticed for
 * weeks twice, because a task that never starts sends no failure mail.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class BackupMonitor {

    private static final DateTimeFormatter FORMAT =
            DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm").withZone(ZoneId.of("Europe/Berlin"));

    private final UserRepository userRepository;
    private final NotificationService notificationService;

    /** Empty = monitoring off (dev). */
    @Value("${app.backup.status-file:}")
    private String statusFile;

    @Value("${app.backup.max-age-hours:48}")
    private long maxAgeHours;

    // Midday, so the morning runs of the Synology (from 08:00) have had their chance
    @Scheduled(cron = "0 0 12 * * *", zone = "Europe/Berlin")
    public void checkDaily() {
        check(Instant.now());
    }

    void check(Instant now) {
        if (!StringUtils.hasText(statusFile)) return;
        Optional<Instant> last = lastBackup();
        if (last.isPresent() && last.get().isAfter(now.minus(Duration.ofHours(maxAgeHours)))) {
            log.info("Last database backup confirmed {}", FORMAT.format(last.get()));
            return;
        }
        String since = last.map(FORMAT::format).orElse("unbekannt");
        log.warn("No database backup confirmed since {} — alerting admins", since);
        userRepository.findByRole(Role.ADMIN)
                .forEach(admin -> notificationService.sendBackupMissing(admin, since));
    }

    private Optional<Instant> lastBackup() {
        try {
            return Optional.of(Files.getLastModifiedTime(Path.of(statusFile)).toInstant());
        } catch (IOException e) {
            return Optional.empty();
        }
    }
}
