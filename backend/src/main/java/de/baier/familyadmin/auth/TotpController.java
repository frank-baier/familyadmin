package de.baier.familyadmin.auth;

import de.baier.familyadmin.config.ClientIp;
import de.baier.familyadmin.user.User;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;

/** Setting up the TOTP second factor for the admins' password emergency access (profile page). */
@RestController
@RequestMapping("/api/auth/totp")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class TotpController {

    public record CodeRequest(@NotBlank String code) {}

    private final TotpService totpService;
    private final LoginThrottle loginThrottle;

    @GetMapping
    public TotpService.Status status(@AuthenticationPrincipal User user) {
        return totpService.status(user.getId());
    }

    @PostMapping("/setup")
    public ResponseEntity<?> startSetup(@AuthenticationPrincipal User user) {
        if (totpService.isEnabled(user.getId())) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Der zweite Faktor ist schon eingerichtet."));
        }
        return ResponseEntity.ok(totpService.startSetup(user));
    }

    @PostMapping("/confirm")
    public ResponseEntity<?> confirm(@AuthenticationPrincipal User user, @Valid @RequestBody CodeRequest request,
                                     HttpServletRequest http) {
        return withCode(user, http, () -> totpService.confirmSetup(user, request.code())
                .map(codes -> Map.<String, Object>of("backupCodes", codes)));
    }

    @PostMapping("/backup-codes")
    public ResponseEntity<?> regenerate(@AuthenticationPrincipal User user, @Valid @RequestBody CodeRequest request,
                                        HttpServletRequest http) {
        return withCode(user, http, () -> totpService.regenerateBackupCodes(user, request.code())
                .map(codes -> Map.<String, Object>of("backupCodes", codes)));
    }

    @PostMapping("/disable")
    public ResponseEntity<?> disable(@AuthenticationPrincipal User user, @Valid @RequestBody CodeRequest request,
                                     HttpServletRequest http) {
        return withCode(user, http, () -> totpService.disable(user, request.code())
                ? Optional.of(Map.<String, Object>of("disabled", true)) : Optional.empty());
    }

    /** Runs a code check under the login lockout, so codes cannot be guessed through these endpoints. */
    private ResponseEntity<?> withCode(User user, HttpServletRequest http, Supplier<Optional<Map<String, Object>>> action) {
        String ip = ClientIp.of(http);
        long wait = loginThrottle.retryAfterSeconds(user.getEmail(), ip);
        if (wait > 0) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, String.valueOf(wait))
                    .body(Map.of("error", "Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen."));
        }
        Optional<Map<String, Object>> result = action.get();
        if (result.isEmpty()) {
            loginThrottle.recordFailure(user.getEmail(), ip);
            return ResponseEntity.badRequest().body(Map.of("error", "Der Code stimmt nicht. Bitte den aktuellen Code eingeben."));
        }
        return ResponseEntity.ok(result.get());
    }
}
