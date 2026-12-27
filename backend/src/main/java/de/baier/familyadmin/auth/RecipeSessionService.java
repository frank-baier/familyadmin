package de.baier.familyadmin.auth;

import de.baier.familyadmin.user.User;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * One-year sign-in per device for the recipes only (see {@link RecipesScope}): full use there,
 * while every other app keeps asking for the normal sign-in after a week without use.
 *
 * Like refresh tokens the key is not rotated, and only its hash is stored.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class RecipeSessionService {

    public static final int TTL_DAYS = 365;

    private static final SecureRandom RANDOM = new SecureRandom();

    private final JdbcTemplate jdbc;

    /**
     * Key for this device: the one it already has if that is valid for the same user (its year
     * starts again), else a new one.
     */
    public String ensure(User user, List<String> candidates) {
        for (String token : candidates) {
            if (use(token).filter(user.getId()::equals).isPresent()) return token;
        }
        candidates.forEach(this::revoke);
        jdbc.update("DELETE FROM recipe_sessions WHERE expires_at < NOW()");

        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        jdbc.update("""
                INSERT INTO recipe_sessions (user_id, token_hash, expires_at)
                VALUES (?, ?, NOW() + make_interval(days => ?))""", user.getId(), hash(token), TTL_DAYS);
        return token;
    }

    /** User the key belongs to, if it is still valid. Every use starts the year again. */
    public Optional<UUID> use(String token) {
        return jdbc.query("""
                UPDATE recipe_sessions SET last_used_at = NOW(), expires_at = NOW() + make_interval(days => ?)
                WHERE token_hash = ? AND expires_at > NOW() RETURNING user_id""",
                (rs, i) -> rs.getObject("user_id", UUID.class), TTL_DAYS, hash(token)).stream().findFirst();
    }

    public void revoke(String token) {
        jdbc.update("DELETE FROM recipe_sessions WHERE token_hash = ?", hash(token));
    }

    public void revokeAll(UUID userId) {
        jdbc.update("DELETE FROM recipe_sessions WHERE user_id = ?", userId);
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
