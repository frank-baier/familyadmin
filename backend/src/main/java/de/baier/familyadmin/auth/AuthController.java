package de.baier.familyadmin.auth;

import de.baier.familyadmin.config.ClientIp;
import de.baier.familyadmin.user.Role;
import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserResponse;
import de.baier.familyadmin.user.UserService;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private static final String COOKIE_NAME = "refresh_token";

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserService userService;
    private final RefreshTokenService refreshTokenService;
    private final LoginThrottle loginThrottle;
    private final GoogleLoginService googleLoginService;

    /**
     * Domain the refresh cookie is shared across (e.g. "admin.baier-family.de" makes it
     * valid for all module subdomains below it). Empty = host-only cookie (dev, single host).
     */
    @Value("${app.auth.cookie-domain:}")
    private String cookieDomain;

    @Value("${app.auth.cookie-secure:false}")
    private boolean cookieSecure;

    @PostMapping("/login")
    @Transactional
    public ResponseEntity<LoginResponse> login(@Valid @RequestBody LoginRequest request,
                                               HttpServletRequest httpRequest,
                                               HttpServletResponse response) {
        String ip = ClientIp.of(httpRequest);
        long wait = loginThrottle.retryAfterSeconds(request.email(), ip);
        if (wait > 0) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, String.valueOf(wait)).build();
        }
        User user;
        try {
            Authentication auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(request.email(), request.password()));
            user = (User) auth.getPrincipal();
            // Password login is the admins' emergency access only; everyone else signs in with
            // Google. Checked after the password, and answered exactly like a wrong password,
            // so the response never tells whether an account exists or which role it has.
            if (user.getRole() != Role.ADMIN) {
                throw new BadCredentialsException("Password login is for admins only");
            }
        } catch (AuthenticationException e) {
            loginThrottle.recordFailure(request.email(), ip);
            throw e;
        }
        loginThrottle.recordSuccess(request.email());
        String jti = refreshTokenService.issue(user);

        setRefreshCookie(response, jti);
        return ResponseEntity.ok(new LoginResponse(jwtService.generateAccessToken(user), UserResponse.from(user)));
    }

    /** Whether the Google button is shown, and with which OAuth client ID. */
    @GetMapping("/google/config")
    public Map<String, Object> googleConfig() {
        Map<String, Object> body = new HashMap<>();
        body.put("enabled", googleLoginService.isEnabled());
        body.put("clientId", googleLoginService.clientId());
        return body;
    }

    @PostMapping("/google")
    @Transactional
    public ResponseEntity<LoginResponse> googleLogin(@Valid @RequestBody GoogleCredentialRequest request,
                                                     HttpServletRequest httpRequest,
                                                     HttpServletResponse response) {
        String ip = ClientIp.of(httpRequest);
        long wait = loginThrottle.retryAfterSeconds(null, ip);
        if (wait > 0) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .header(HttpHeaders.RETRY_AFTER, String.valueOf(wait)).build();
        }
        Optional<User> user = googleLoginService.login(request.credential());
        if (user.isEmpty()) {
            loginThrottle.recordFailure(null, ip);
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        String jti = refreshTokenService.issue(user.get());
        setRefreshCookie(response, jti);
        return ResponseEntity.ok(new LoginResponse(jwtService.generateAccessToken(user.get()), UserResponse.from(user.get())));
    }

    /** Link the signed-in user's account to a Google account (needed when the e-mails differ). */
    @PostMapping("/google/link")
    public ResponseEntity<?> linkGoogle(@AuthenticationPrincipal User user,
                                        @Valid @RequestBody GoogleCredentialRequest request) {
        if (user == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        return switch (googleLoginService.link(user, request.credential())) {
            case LINKED -> ResponseEntity.ok(UserResponse.from(userService.findById(user.getId())));
            case INVALID_TOKEN -> ResponseEntity.badRequest().body(Map.of("error", "Google-Anmeldung ungültig."));
            case TAKEN -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Dieses Google-Konto ist schon mit einem anderen Benutzer verknüpft."));
        };
    }

    @DeleteMapping("/google/link")
    public ResponseEntity<?> unlinkGoogle(@AuthenticationPrincipal User user) {
        if (user == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        // Members can only sign in with Google: unlinking would lock them out.
        if (user.getRole() != Role.ADMIN) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Ohne Google-Verknüpfung könntest du dich nicht mehr anmelden."));
        }
        return ResponseEntity.ok(UserResponse.from(googleLoginService.unlink(user)));
    }

    @PostMapping("/refresh")
    @Transactional
    public ResponseEntity<LoginResponse> refresh(HttpServletRequest request,
                                                 HttpServletResponse response) {
        List<String> candidates = getRefreshCookies(request);
        if (candidates.isEmpty()) return ResponseEntity.status(401).build();

        return refreshTokenService.renew(candidates)
                .map(session -> {
                    setRefreshCookie(response, session.jti());
                    return ResponseEntity.ok(new LoginResponse(
                            jwtService.generateAccessToken(session.user()), UserResponse.from(session.user())));
                })
                .orElseGet(() -> {
                    clearRefreshCookie(response);
                    return ResponseEntity.status(401).build();
                });
    }

    @PostMapping("/logout")
    @Transactional
    public ResponseEntity<Void> logout(HttpServletRequest request,
                                       HttpServletResponse response) {
        refreshTokenService.revoke(getRefreshCookies(request));
        clearRefreshCookie(response);
        return ResponseEntity.noContent().build();
    }

    /** Signs the user out on every device. */
    @PostMapping("/logout-all")
    @Transactional
    public ResponseEntity<Void> logoutAll(@AuthenticationPrincipal User user, HttpServletResponse response) {
        if (user == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        refreshTokenService.revokeAll(user);
        clearRefreshCookie(response);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    public ResponseEntity<UserResponse> me(@AuthenticationPrincipal User user) {
        if (user == null) return ResponseEntity.status(401).build();
        return ResponseEntity.ok(UserResponse.from(user));
    }

    private void setRefreshCookie(HttpServletResponse response, String jti) {
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookie(jti, Duration.ofSeconds(RefreshTokenService.REFRESH_TTL_SECONDS), cookieDomain).toString());
        if (!cookieDomain.isBlank()) {
            // Remove a pre-existing host-only cookie, otherwise the browser keeps sending both.
            response.addHeader(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO, "").toString());
        }
    }

    private void clearRefreshCookie(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO, cookieDomain).toString());
        if (!cookieDomain.isBlank()) {
            response.addHeader(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO, "").toString());
        }
    }

    private ResponseCookie cookie(String value, Duration maxAge, String domain) {
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from(COOKIE_NAME, value)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .maxAge(maxAge)
                .sameSite("Lax");
        if (!domain.isBlank()) builder.domain(domain);
        return builder.build();
    }

    /** All refresh_token cookies sent — during migration a host-only and a domain cookie can coexist. */
    private List<String> getRefreshCookies(HttpServletRequest request) {
        if (request.getCookies() == null) return List.of();
        return Arrays.stream(request.getCookies())
                .filter(c -> COOKIE_NAME.equals(c.getName()))
                .map(Cookie::getValue)
                .filter(v -> v != null && !v.isBlank())
                .distinct()
                .toList();
    }
}
