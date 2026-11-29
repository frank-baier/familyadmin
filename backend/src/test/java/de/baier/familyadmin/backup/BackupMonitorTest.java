package de.baier.familyadmin.backup;

import de.baier.familyadmin.notification.NotificationService;
import de.baier.familyadmin.user.Role;
import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserRepository;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

class BackupMonitorTest {

    private static final Instant NOW = Instant.parse("2026-11-29T11:00:00Z");

    @TempDir Path dir;
    private final UserRepository users = mock(UserRepository.class);
    private final NotificationService notifications = mock(NotificationService.class);
    private final User admin = new User();
    private BackupMonitor monitor;
    private Path status;

    @BeforeEach
    void setUp() {
        status = dir.resolve("last-ok");
        monitor = new BackupMonitor(users, notifications);
        ReflectionTestUtils.setField(monitor, "statusFile", status.toString());
        ReflectionTestUtils.setField(monitor, "maxAgeHours", 48L);
        when(users.findByRole(Role.ADMIN)).thenReturn(List.of(admin));
    }

    private void backupAt(Instant when) throws Exception {
        Files.writeString(status, "ok");
        Files.setLastModifiedTime(status, FileTime.from(when));
    }

    @Test
    void quietWhileBackupsAreRecent() throws Exception {
        backupAt(NOW.minus(Duration.ofHours(28)));   // yesterday's run, one day skipped is fine
        monitor.check(NOW);
        verifyNoInteractions(notifications);
    }

    @Test
    void alertsAdminsWhenBackupIsStale() throws Exception {
        backupAt(Instant.parse("2026-11-26T07:30:00Z"));
        monitor.check(NOW);
        verify(notifications).sendBackupMissing(admin, "26.11.2026 08:30");
    }

    @Test
    void alertsWhenNoBackupWasEverConfirmed() {
        monitor.check(NOW);
        verify(notifications).sendBackupMissing(eq(admin), eq("unbekannt"));
    }

    @Test
    void offWithoutStatusFile() {
        ReflectionTestUtils.setField(monitor, "statusFile", "");
        monitor.check(NOW);
        verify(notifications, never()).sendBackupMissing(any(), any());
    }
}
