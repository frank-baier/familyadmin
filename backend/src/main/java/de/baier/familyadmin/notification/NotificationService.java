package de.baier.familyadmin.notification;

import de.baier.familyadmin.user.User;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    private final JavaMailSender mailSender;

    @Value("${app.frontend.url}")
    private String appUrl;

    @Value("${app.mail.from}")
    private String mailFrom;

    @Async
    public void sendTaskAssigned(User recipient, String assignerName,
                                 String taskTitle, String taskId, String dueDate) {
        String taskUrl = ModuleLinks.of(appUrl, "tasks", "/tasks/" + taskId);
        String dueDateStr = dueDate != null ? dueDate : "kein Fälligkeitsdatum";

        sendEmail(recipient.getEmail(),
                "Neue Aufgabe: " + taskTitle,
                "Hallo " + recipient.getName() + ",\n\n" +
                assignerName + " hat dir eine neue Aufgabe zugewiesen:\n\n" +
                "Aufgabe: " + taskTitle + "\n" +
                "Fällig: " + dueDateStr + "\n\n" +
                taskUrl);
    }

    @Async
    public void sendChecklistComplete(User recipient, String taskTitle, String taskId) {
        String taskUrl = ModuleLinks.of(appUrl, "tasks", "/tasks/" + taskId);

        sendEmail(recipient.getEmail(),
                "Checkliste abgeschlossen: " + taskTitle,
                "Hallo " + recipient.getName() + ",\n\n" +
                "Alle Checklistenpunkte der Aufgabe \"" + taskTitle + "\" wurden erledigt.\n\n" +
                taskUrl);
    }

    @Async
    public void sendTaskReminder(User recipient, String taskTitle,
                                 String taskId, String dueDate, boolean isOverdue) {
        String taskUrl = ModuleLinks.of(appUrl, "tasks", "/tasks/" + taskId);

        String subject = isOverdue ? "Überfällig: " + taskTitle : "Erinnerung: " + taskTitle;
        String intro = isOverdue
                ? "Hallo " + recipient.getName() + ",\n\ndie folgende Aufgabe ist überfällig:\n\n"
                : "Hallo " + recipient.getName() + ",\n\nErinnerung an folgende Aufgabe:\n\n";
        sendEmail(recipient.getEmail(), subject,
                intro + "Aufgabe: " + taskTitle + "\nFällig: " + dueDate + "\n\n" + taskUrl);
    }

    @Async
    public void sendBackupMissing(User recipient, String lastBackup) {
        sendEmail(recipient.getEmail(),
                "FamilyAdmin: Datenbank-Backup fehlt",
                "Hallo " + recipient.getName() + ",\n\n" +
                "seit " + lastBackup + " ist kein Datenbank-Backup mehr auf der Synology angekommen.\n\n" +
                "Bitte den Task \"Backup Family Admin\" in der DSM-Aufgabenplanung prüfen " +
                "(ops/backup/synology-pull-backup.sh).");
    }

    private void sendEmail(String to, String subject, String text) {
        try {
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(mailFrom);
            msg.setTo(to);
            msg.setSubject(subject);
            msg.setText(text);
            mailSender.send(msg);
            log.info("Email sent to {} — {}", to, subject);
        } catch (Exception e) {
            log.error("Email failed to {}: {}", to, e.getMessage());
        }
    }
}
