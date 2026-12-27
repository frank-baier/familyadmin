package de.baier.familyadmin.auth;

import de.baier.familyadmin.user.User;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class RefreshTokenServiceTest {

    private final Map<String, RefreshToken> db = new ConcurrentHashMap<>();
    private RefreshTokenService service;
    private User user;

    @BeforeEach
    void setUp() {
        RefreshTokenRepository repo = mock(RefreshTokenRepository.class);
        when(repo.findByJti(anyString())).thenAnswer(i -> Optional.ofNullable(db.get(i.<String>getArgument(0))));
        doAnswer(i -> db.remove(i.<String>getArgument(0))).when(repo).deleteByJti(anyString());
        doAnswer(i -> { db.get(i.<String>getArgument(0)).setExpiresAt(i.getArgument(1)); return null; })
                .when(repo).extend(anyString(), any());
        when(repo.save(any(RefreshToken.class))).thenAnswer(i -> {
            RefreshToken t = i.getArgument(0);
            db.put(t.getJti(), t);
            return t;
        });

        JwtService jwt = mock(JwtService.class);
        AtomicInteger n = new AtomicInteger();
        when(jwt.generateRefreshToken()).thenAnswer(i -> "jti-" + n.incrementAndGet());

        service = new RefreshTokenService(repo, jwt);
        user = new User();
        user.setId(UUID.randomUUID());
    }

    @Test
    void deviceKeepsItsKeyAndItsWeekStartsAgain() {
        String key = service.issue(user);
        db.get(RefreshTokenService.hash(key)).setExpiresAt(Instant.now().plusSeconds(60));

        // Several apps, or a repeat after a lost response: always the same key
        assertThat(service.renew(List.of(key)).orElseThrow().jti()).isEqualTo(key);
        assertThat(service.renew(List.of(key)).orElseThrow().user().getId()).isEqualTo(user.getId());

        assertThat(db.get(RefreshTokenService.hash(key)).getExpiresAt())
                .isBetween(Instant.now().plus(Duration.ofDays(6)), Instant.now().plus(Duration.ofDays(7)));
    }

    @Test
    void storesOnlyTheHash() {
        String key = service.issue(user);

        assertThat(db).containsOnlyKeys(RefreshTokenService.hash(key)).doesNotContainKey(key);
        assertThat(service.renew(List.of(RefreshTokenService.hash(key)))).isEmpty();
    }

    @Test
    void keyIsRejectedAfterLogout() {
        String key = service.issue(user);
        service.revoke(List.of(key));

        assertThat(service.renew(List.of(key))).isEmpty();
    }

    @Test
    void unknownOrExpiredTokensAreRejected() {
        assertThat(service.renew(List.of("nope"))).isEmpty();

        String old = RefreshTokenService.hash("old");
        db.put(old, RefreshToken.builder().user(user).jti(old)
                .expiresAt(Instant.now().minusSeconds(1)).build());
        assertThat(service.renew(List.of("old"))).isEmpty();
        assertThat(db).doesNotContainKey(old);
    }

    @Test
    void picksTheValidCookieWhenHostOnlyAndDomainCookieCoexist() {
        String valid = service.issue(user);
        var session = service.renew(List.of("stale-host-only", valid)).orElseThrow();

        assertThat(session.user().getId()).isEqualTo(user.getId());
    }
}
