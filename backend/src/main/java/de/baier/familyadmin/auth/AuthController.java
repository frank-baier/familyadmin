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
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private static final String COOKIE_NAME = "refresh_token";
    private static final String RECIPES_COOKIE = "recipes_session";

    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;
    private final UserService userService;
    private final RefreshTokenService refreshTokenService;
    private final RecipeSessionService recipeSessionService;
    private final LoginThrottle loginThrottle;
    private final GoogleLoginService googleLoginService;
    private final TotpService totpService;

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
    public ResponseEntity<?> login(@Valid @RequestBody LoginRequest request,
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
        // Second factor (TOTP or backup code) for the admins' password emergency access.
        switch (totpService.checkLogin(user, request.code())) {
            case CODE_REQUIRED -> {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("totpRequired", true,
                        "error", "Bitte den 6-stelligen Code aus deiner Authenticator-App eingeben."));
            }
            case SETUP_REQUIRED -> {
                return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("totpSetupRequired", true,
                        "error", "Der Notzugang braucht einen zweiten Faktor. Melde dich mit Google an und richte ihn im Profil ein."));
            }
            case INVALID_CODE -> {
                loginThrottle.recordFailure(request.email(), ip);
                throw new BadCredentialsException("Invalid second factor");
            }
            case OK -> { }
        }
        loginThrottle.recordSuccess(request.email());
        String jti = refreshTokenService.issue(user);

        setRefreshCookie(response, jti);
        keepRecipesOpen(user, httpRequest, response);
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
        keepRecipesOpen(user.get(), httpRequest, response);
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
        List<String> candidates = getCookies(request, COOKIE_NAME);
        if (candidates.isEmpty()) return ResponseEntity.status(401).build();

        return refreshTokenService.renew(candidates)
                .map(session -> {
                    setRefreshCookie(response, session.jti());
                    keepRecipesOpen(session.user(), request, response);
                    return ResponseEntity.ok(new LoginResponse(
                            jwtService.generateAccessToken(session.user()), UserResponse.from(session.user())));
                })
                .orElseGet(() -> {
                    clearRefreshCookie(response);
                    return ResponseEntity.status(401).build();
                });
    }

    /**
     * Access for the recipes app when the normal session has expired: a token that opens
     * the recipes and nothing else (see {@link RecipesScope}), from the device's one-year recipe session.
     */
    @PostMapping("/recipes/refresh")
    @Transactional
    public ResponseEntity<LoginResponse> refreshRecipes(HttpServletRequest request,
                                                        HttpServletResponse response) {
        for (String token : getCookies(request, RECIPES_COOKIE)) {
            Optional<User> user = recipeSessionService.use(token).map(userService::findById)
                    .filter(u -> u.effectiveModules().contains(RecipesScope.MODULE));
            if (user.isPresent()) {
                setRecipesCookie(response, token);
                return ResponseEntity.ok(new LoginResponse(
                        jwtService.generateRecipesToken(user.get()), UserResponse.recipesOnly(user.get())));
            }
        }
        clearRecipesCookie(response);
        return ResponseEntity.status(401).build();
    }

    @PostMapping("/logout")
    @Transactional
    public ResponseEntity<Void> logout(HttpServletRequest request,
                                       HttpServletResponse response) {
        refreshTokenService.revoke(getCookies(request, COOKIE_NAME));
        getCookies(request, RECIPES_COOKIE).forEach(recipeSessionService::revoke);
        clearRefreshCookie(response);
        clearRecipesCookie(response);
        return ResponseEntity.noContent().build();
    }

    /** Signs the user out on every device, recipe sessions included. */
    @PostMapping("/logout-all")
    @Transactional
    public ResponseEntity<Void> logoutAll(@AuthenticationPrincipal User user, HttpServletResponse response) {
        if (user == null) return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        refreshTokenService.revokeAll(user);
        recipeSessionService.revokeAll(user.getId());
        clearRefreshCookie(response);
        clearRecipesCookie(response);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    public ResponseEntity<UserResponse> me(@AuthenticationPrincipal User user, Authentication authentication) {
        if (user == null) return ResponseEntity.status(401).build();
        boolean recipesOnly = authentication.getAuthorities().stream()
                .anyMatch(a -> RecipesScope.AUTHORITY.equals(a.getAuthority()));
        return ResponseEntity.ok(recipesOnly ? UserResponse.recipesOnly(user) : UserResponse.from(user));
    }

    /** Signed in on the recipes host: remember this device for a year, for the recipes only. */
    private void keepRecipesOpen(User user, HttpServletRequest request, HttpServletResponse response) {
        if (!request.getServerName().toLowerCase(Locale.ROOT).startsWith("recipes.")
                || !user.effectiveModules().contains(RecipesScope.MODULE)) return;
        setRecipesCookie(response, recipeSessionService.ensure(user, getCookies(request, RECIPES_COOKIE)));
    }

    // Shared across the module hosts like the refresh cookie, so signing out anywhere ends it too.
    private void setRecipesCookie(HttpServletResponse response, String token) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie(RECIPES_COOKIE, token,
                Duration.ofDays(RecipeSessionService.TTL_DAYS), cookieDomain).toString());
    }

    private void clearRecipesCookie(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookie(RECIPES_COOKIE, "", Duration.ZERO, cookieDomain).toString());
    }

    private void setRefreshCookie(HttpServletResponse response, String jti) {
        response.addHeader(HttpHeaders.SET_COOKIE,
                cookie(COOKIE_NAME, jti, Duration.ofSeconds(RefreshTokenService.REFRESH_TTL_SECONDS), cookieDomain).toString());
        if (!cookieDomain.isBlank()) {
            // Remove a pre-existing host-only cookie, otherwise the browser keeps sending both.
            response.addHeader(HttpHeaders.SET_COOKIE, cookie(COOKIE_NAME, "", Duration.ZERO, "").toString());
        }
    }

    private void clearRefreshCookie(HttpServletResponse response) {
        response.addHeader(HttpHeaders.SET_COOKIE, cookie(COOKIE_NAME, "", Duration.ZERO, cookieDomain).toString());
        if (!cookieDomain.isBlank()) {
            response.addHeader(HttpHeaders.SET_COOKIE, cookie(COOKIE_NAME, "", Duration.ZERO, "").toString());
        }
    }

    private ResponseCookie cookie(String name, String value, Duration maxAge, String domain) {
        ResponseCookie.ResponseCookieBuilder builder = ResponseCookie.from(name, value)
                .httpOnly(true)
                .secure(cookieSecure)
                .path("/")
                .maxAge(maxAge)
                .sameSite("Lax");
        if (!domain.isBlank()) builder.domain(domain);
        return builder.build();
    }

    /** All cookies of that name — a host-only and a domain cookie can coexist (migration of refresh_token). */
    private List<String> getCookies(HttpServletRequest request, String name) {
        if (request.getCookies() == null) return List.of();
        return Arrays.stream(request.getCookies())
                .filter(c -> name.equals(c.getName()))
                .map(Cookie::getValue)
                .filter(v -> v != null && !v.isBlank())
                .distinct()
                .toList();
    }
}
