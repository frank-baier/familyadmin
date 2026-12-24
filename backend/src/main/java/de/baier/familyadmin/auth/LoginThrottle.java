package de.baier.familyadmin.auth;

import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Brakes password guessing on /api/auth/login. Failed attempts are counted per e-mail and per
 * client IP in a sliding window; past the limit that key waits until the window has passed.
 * A successful login clears the e-mail's count. In memory only: a restart resets it, which is fine
 * for a single backend instance.
 */
@Component
public class LoginThrottle {

    static final int MAX_FAILURES_PER_EMAIL = 5;
    static final int MAX_FAILURES_PER_IP = 20;
    static final Duration WINDOW = Duration.ofMinutes(15);

    private record Failures(int count, Instant windowStart) {}

    private final Map<String, Failures> byEmail = new ConcurrentHashMap<>();
    private final Map<String, Failures> byIp = new ConcurrentHashMap<>();
    private final Clock clock;

    public LoginThrottle() {
        this(Clock.systemUTC());
    }

    LoginThrottle(Clock clock) {
        this.clock = clock;
    }

    /** Seconds the caller must wait before trying again, or 0 if a try is allowed now. */
    public long retryAfterSeconds(String email, String ip) {
        return Math.max(wait(byEmail, key(email), MAX_FAILURES_PER_EMAIL),
                wait(byIp, ip, MAX_FAILURES_PER_IP));
    }

    public void recordFailure(String email, String ip) {
        bump(byEmail, key(email));
        bump(byIp, ip);
    }

    public void recordSuccess(String email) {
        byEmail.remove(key(email));
    }

    private long wait(Map<String, Failures> map, String key, int max) {
        if (key == null) return 0;
        Failures f = map.get(key);
        if (f == null || f.count() < max) return 0;
        long left = Duration.between(clock.instant(), f.windowStart().plus(WINDOW)).toSeconds();
        if (left <= 0) {
            map.remove(key, f);
            return 0;
        }
        return left;
    }

    private void bump(Map<String, Failures> map, String key) {
        if (key == null) return;
        Instant now = clock.instant();
        map.compute(key, (k, f) -> f == null || now.isAfter(f.windowStart().plus(WINDOW))
                ? new Failures(1, now)
                : new Failures(f.count() + 1, f.windowStart()));
        if (map.size() > 10_000) {
            // Never grow without bound under a spray of random e-mails or IPs
            map.entrySet().removeIf(e -> now.isAfter(e.getValue().windowStart().plus(WINDOW)));
        }
    }

    private static String key(String email) {
        return email == null ? null : email.trim().toLowerCase(Locale.ROOT);
    }
}
