package de.baier.familyadmin.auth;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class LoginThrottleTest {

    private static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-12-24T10:00:00Z");
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private final MutableClock clock = new MutableClock();
    private final LoginThrottle throttle = new LoginThrottle(clock);

    @Test
    void blocksAnEmailAfterTooManyFailuresUntilTheWindowPasses() {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES_PER_EMAIL; i++) {
            assertThat(throttle.retryAfterSeconds("a@x.de", "1.1.1." + i)).isZero();
            throttle.recordFailure("A@x.de ", "1.1.1." + i);
        }
        assertThat(throttle.retryAfterSeconds("a@x.de", "9.9.9.9")).isPositive();

        clock.now = clock.now.plus(LoginThrottle.WINDOW).plusSeconds(1);
        assertThat(throttle.retryAfterSeconds("a@x.de", "9.9.9.9")).isZero();
    }

    @Test
    void blocksAnIpThatSpraysManyEmails() {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES_PER_IP; i++) {
            throttle.recordFailure("user" + i + "@x.de", "6.6.6.6");
        }
        assertThat(throttle.retryAfterSeconds("other@x.de", "6.6.6.6")).isPositive();
        assertThat(throttle.retryAfterSeconds("other@x.de", "7.7.7.7")).isZero();
    }

    @Test
    void successClearsTheEmailCount() {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES_PER_EMAIL - 1; i++) {
            throttle.recordFailure("a@x.de", "1.1.1.1");
        }
        throttle.recordSuccess("a@x.de");
        throttle.recordFailure("a@x.de", "1.1.1.1");
        assertThat(throttle.retryAfterSeconds("a@x.de", "2.2.2.2")).isZero();
    }

    @Test
    void failuresOutsideTheWindowStartANewOne() {
        for (int i = 0; i < LoginThrottle.MAX_FAILURES_PER_EMAIL - 1; i++) {
            throttle.recordFailure("a@x.de", "1.1.1.1");
        }
        clock.now = clock.now.plus(LoginThrottle.WINDOW).plus(Duration.ofMinutes(1));
        throttle.recordFailure("a@x.de", "1.1.1.1");
        assertThat(throttle.retryAfterSeconds("a@x.de", "1.1.1.1")).isZero();
    }
}
