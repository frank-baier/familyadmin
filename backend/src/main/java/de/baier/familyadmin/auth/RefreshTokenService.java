package de.baier.familyadmin.auth;

import de.baier.familyadmin.user.User;

import lombok.RequiredArgsConstructor;
import org.hibernate.Hibernate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

/**
 * One sign-in per device for all apps, valid for a week from its last use. The recipes stay open
 * longer, see {@link RecipeSessionService}.
 *
 * A device keeps its key: exchanging it on every use would sign the device out whenever a
 * response is lost on bad Wi-Fi, or when several apps sharing the cookie refresh at once.
 * Only the key's hash is stored, so a database backup does not open anybody's session.
 */
@Service
@RequiredArgsConstructor
@Transactional
public class RefreshTokenService {

    public static final int REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

    private final RefreshTokenRepository refreshTokenRepository;
    private final JwtService jwtService;

    public record Session(User user, String jti) {}

    public String issue(User user) {
        String jti = jwtService.generateRefreshToken();
        refreshTokenRepository.save(RefreshToken.builder()
                .user(user)
                .jti(hash(jti))
                .expiresAt(Instant.now().plusSeconds(REFRESH_TTL_SECONDS))
                .build());
        return jti;
    }

    /**
     * The session of the first valid key among {@code candidates} (a browser can send more than
     * one refresh_token cookie while host-only cookies are migrated to the shared domain).
     * Its week starts again.
     */
    public Optional<Session> renew(List<String> candidates) {
        Instant now = Instant.now();
        for (String jti : candidates) {
            Optional<RefreshToken> stored = refreshTokenRepository.findByJti(hash(jti));
            if (stored.isEmpty()) continue;
            RefreshToken token = stored.get();
            if (token.getExpiresAt().isBefore(now)) {
                refreshTokenRepository.deleteByJti(token.getJti());
                continue;
            }
            refreshTokenRepository.extend(token.getJti(), now.plusSeconds(REFRESH_TTL_SECONDS));
            return Optional.of(new Session((User) Hibernate.unproxy(token.getUser()), jti));
        }
        return Optional.empty();
    }

    public void revoke(List<String> candidates) {
        candidates.forEach(jti -> refreshTokenRepository.deleteByJti(hash(jti)));
    }

    /** Signs the user out on every device. */
    public void revokeAll(User user) {
        refreshTokenRepository.deleteByUser(user);
    }

    static String hash(String jti) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(jti.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
