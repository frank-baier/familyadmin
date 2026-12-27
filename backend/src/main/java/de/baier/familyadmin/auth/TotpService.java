package de.baier.familyadmin.auth;

import de.baier.familyadmin.user.User;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;

/**
 * Second factor for the admins' password emergency access: a TOTP code from an authenticator
 * app, or one of ten single-use backup codes. Google sign-in does not use it (Google has its own).
 */
@Slf4j
@Service
public class TotpService {

    public static final String ISSUER = "FamilyAdmin";
    static final int BACKUP_CODES = 10;
    private static final String BACKUP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no 0/o, 1/l/i
    private static final SecureRandom RANDOM = new SecureRandom();

    /** Outcome of the second-factor check after a correct admin password. */
    public enum Gate { OK, CODE_REQUIRED, INVALID_CODE, SETUP_REQUIRED }

    public record Status(boolean enabled, Instant enabledAt, int backupCodesLeft,
                         boolean pendingSetup, LocalDate requiredFrom) {}

    public record Setup(String secret, String otpauthUri) {}

    private final JdbcTemplate jdbc;
    private final TotpSecretBox box;
    private final Clock clock;
    /** Admins without TOTP may still use the password alone until this day (transition). */
    private final LocalDate requiredFrom;

    @Autowired
    public TotpService(JdbcTemplate jdbc, TotpSecretBox box,
                       @Value("${app.auth.admin-totp-required-from:2027-01-31}") LocalDate requiredFrom) {
        this(jdbc, box, Clock.systemUTC(), requiredFrom);
    }

    TotpService(JdbcTemplate jdbc, TotpSecretBox box, Clock clock, LocalDate requiredFrom) {
        this.jdbc = jdbc;
        this.box = box;
        this.clock = clock;
        this.requiredFrom = requiredFrom;
    }

    private record Row(String secret, String pendingSecret, Instant enabledAt, long lastStep) {}

    private Optional<Row> row(UUID userId) {
        return jdbc.query("SELECT secret, pending_secret, enabled_at, last_step FROM user_totp WHERE user_id = ?",
                (rs, i) -> new Row(rs.getString(1), rs.getString(2),
                        Optional.ofNullable(rs.getTimestamp(3)).map(Timestamp::toInstant).orElse(null), rs.getLong(4)),
                userId).stream().findFirst();
    }

    public boolean isEnabled(UUID userId) {
        return row(userId).map(r -> r.secret() != null).orElse(false);
    }

    public Status status(UUID userId) {
        Optional<Row> r = row(userId);
        Integer left = jdbc.queryForObject(
                "SELECT count(*) FROM totp_backup_codes WHERE user_id = ? AND used_at IS NULL", Integer.class, userId);
        return new Status(r.map(x -> x.secret() != null).orElse(false), r.map(Row::enabledAt).orElse(null),
                left == null ? 0 : left, r.map(x -> x.pendingSecret() != null).orElse(false), requiredFrom);
    }

    /**
     * The check after a correct admin password: a valid code is required once TOTP is set up;
     * without TOTP the password alone is accepted until {@link #requiredFrom}.
     */
    @Transactional
    public Gate checkLogin(User user, String code) {
        if (!isEnabled(user.getId())) {
            return LocalDate.now(clock.withZone(ZoneId.of("Europe/Berlin"))).isBefore(requiredFrom)
                    ? Gate.OK : Gate.SETUP_REQUIRED;
        }
        if (code == null || code.isBlank()) return Gate.CODE_REQUIRED;
        return verify(user.getId(), code) ? Gate.OK : Gate.INVALID_CODE;
    }

    /** Starts (or restarts) a setup: a new secret that becomes active only once a code confirms it. */
    @Transactional
    public Setup startSetup(User user) {
        if (isEnabled(user.getId())) throw new IllegalStateException("TOTP is already set up");
        String secret = TotpCodes.newSecret();
        jdbc.update("""
                INSERT INTO user_totp (user_id, pending_secret) VALUES (?, ?)
                ON CONFLICT (user_id) DO UPDATE SET pending_secret = EXCLUDED.pending_secret, updated_at = now()""",
                user.getId(), box.seal(secret));
        return new Setup(secret, TotpCodes.otpauthUri(ISSUER, user.getEmail(), secret));
    }

    /** Activates the pending secret if the code matches it; returns the new backup codes. */
    @Transactional
    public Optional<List<String>> confirmSetup(User user, String code) {
        Optional<Row> r = row(user.getId()).filter(x -> x.pendingSecret() != null && x.secret() == null);
        if (r.isEmpty()) return Optional.empty();
        String secret = box.open(r.get().pendingSecret());
        OptionalLong step = TotpCodes.matchingStep(secret, code, nowStep(), r.get().lastStep());
        if (step.isEmpty()) return Optional.empty();
        jdbc.update("""
                UPDATE user_totp SET secret = pending_secret, pending_secret = NULL, enabled_at = now(),
                       last_step = ?, updated_at = now() WHERE user_id = ?""", step.getAsLong(), user.getId());
        log.info("TOTP enabled for user {}", user.getId());
        return Optional.of(newBackupCodes(user.getId()));
    }

    /** Turns TOTP off; needs a valid code, so a stolen session alone cannot do it. */
    @Transactional
    public boolean disable(User user, String code) {
        if (!verify(user.getId(), code)) return false;
        jdbc.update("DELETE FROM user_totp WHERE user_id = ?", user.getId());
        jdbc.update("DELETE FROM totp_backup_codes WHERE user_id = ?", user.getId());
        log.info("TOTP disabled for user {}", user.getId());
        return true;
    }

    /** Replaces all backup codes; needs a valid code. */
    @Transactional
    public Optional<List<String>> regenerateBackupCodes(User user, String code) {
        if (!verify(user.getId(), code)) return Optional.empty();
        return Optional.of(newBackupCodes(user.getId()));
    }

    /** A current TOTP code (each accepted once) or an unused backup code. */
    boolean verify(UUID userId, String code) {
        if (code == null || code.isBlank()) return false;
        Optional<Row> r = row(userId).filter(x -> x.secret() != null);
        if (r.isEmpty()) return false;
        String normalised = code.replaceAll("[\\s-]", "").toLowerCase(Locale.ROOT);
        if (normalised.matches("\\d{" + TotpCodes.DIGITS + "}")) {
            OptionalLong step = TotpCodes.matchingStep(box.open(r.get().secret()), normalised, nowStep(), r.get().lastStep());
            // Conditional update: two requests with the same code cannot both pass.
            return step.isPresent() && jdbc.update(
                    "UPDATE user_totp SET last_step = ?, updated_at = now() WHERE user_id = ? AND last_step < ?",
                    step.getAsLong(), userId, step.getAsLong()) == 1;
        }
        boolean used = jdbc.update("""
                UPDATE totp_backup_codes SET used_at = now()
                WHERE id = (SELECT id FROM totp_backup_codes
                            WHERE user_id = ? AND code_hash = ? AND used_at IS NULL LIMIT 1)""",
                userId, hash(normalised)) == 1;
        if (used) log.info("TOTP backup code used by user {}", userId);
        return used;
    }

    private List<String> newBackupCodes(UUID userId) {
        jdbc.update("DELETE FROM totp_backup_codes WHERE user_id = ?", userId);
        List<String> codes = new ArrayList<>();
        for (int i = 0; i < BACKUP_CODES; i++) {
            StringBuilder c = new StringBuilder();
            for (int j = 0; j < 8; j++) {
                if (j == 4) c.append('-');
                c.append(BACKUP_ALPHABET.charAt(RANDOM.nextInt(BACKUP_ALPHABET.length())));
            }
            codes.add(c.toString());
            jdbc.update("INSERT INTO totp_backup_codes (user_id, code_hash) VALUES (?, ?)",
                    userId, hash(c.toString().replace("-", "")));
        }
        return codes;
    }

    private long nowStep() {
        return TotpCodes.stepAt(Instant.now(clock).getEpochSecond());
    }

    static String hash(String normalisedCode) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(normalisedCode.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
