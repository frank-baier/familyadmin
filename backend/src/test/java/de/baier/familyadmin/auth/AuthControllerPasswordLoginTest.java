package de.baier.familyadmin.auth;

import de.baier.familyadmin.user.Role;
import de.baier.familyadmin.user.User;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.util.ReflectionTestUtils;

import java.lang.reflect.Constructor;
import java.util.Arrays;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/** Password login is the admins' emergency access only (with TOTP); members sign in with Google. */
class AuthControllerPasswordLoginTest {

    private final AuthenticationManager authManager = mock(AuthenticationManager.class);
    private final JwtService jwtService = mock(JwtService.class);
    private final RefreshTokenService refreshTokens = mock(RefreshTokenService.class);
    private final LoginThrottle throttle = mock(LoginThrottle.class);
    private final GoogleLoginService google = mock(GoogleLoginService.class);
    private final TotpService totp = mock(TotpService.class);
    private AuthController controller;

    @BeforeEach
    void setUp() {
        controller = newController(Map.of(
                AuthenticationManager.class, authManager, JwtService.class, jwtService,
                RefreshTokenService.class, refreshTokens, LoginThrottle.class, throttle,
                GoogleLoginService.class, google, TotpService.class, totp));
        ReflectionTestUtils.setField(controller, "cookieDomain", "");
        when(refreshTokens.issue(any())).thenReturn(UUID.randomUUID().toString());
        when(jwtService.generateAccessToken(any())).thenReturn("jwt");
        when(totp.checkLogin(any(), any())).thenReturn(TotpService.Gate.OK);
    }

    /** Builds the controller with the given mocks and a plain mock for any other dependency. */
    private static AuthController newController(Map<Class<?>, Object> given) {
        try {
            Constructor<?> c = AuthController.class.getConstructors()[0];
            Object[] args = Arrays.stream(c.getParameterTypes())
                    .map(t -> given.containsKey(t) ? given.get(t) : mock(t)).toArray();
            return (AuthController) c.newInstance(args);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    private void passwordIsCorrectFor(User user) {
        when(authManager.authenticate(any())).thenReturn(
                new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
    }

    private static User user(Role role) {
        User u = new User();
        u.setId(UUID.randomUUID());
        u.setEmail(role.name().toLowerCase() + "@example.de");
        u.setName(role.name());
        u.setPassword("hash");
        u.setRole(role);
        return u;
    }

    @Test
    void adminSignsInWithPassword() {
        User admin = user(Role.ADMIN);
        passwordIsCorrectFor(admin);

        var response = controller.login(new LoginRequest(admin.getEmail(), "secret", null),
                new MockHttpServletRequest(), new MockHttpServletResponse());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        verify(throttle).recordSuccess(admin.getEmail());
    }

    @Test
    void memberWithCorrectPasswordIsRejectedLikeAWrongPassword() {
        User member = user(Role.MEMBER);
        passwordIsCorrectFor(member);
        var httpResponse = new MockHttpServletResponse();

        assertThatThrownBy(() -> controller.login(new LoginRequest(member.getEmail(), "secret", null),
                new MockHttpServletRequest(), httpResponse))
                .isInstanceOf(BadCredentialsException.class);

        verify(throttle).recordFailure(eq(member.getEmail()), any());
        verify(throttle, never()).recordSuccess(any());
        verify(refreshTokens, never()).issue(any());
        assertThat(httpResponse.getHeaders("Set-Cookie")).isEmpty();
    }

    @Test
    void wrongPasswordStillCountsAsFailure() {
        when(authManager.authenticate(any())).thenThrow(new BadCredentialsException("bad"));

        assertThatThrownBy(() -> controller.login(new LoginRequest("x@example.de", "nope", null),
                new MockHttpServletRequest(), new MockHttpServletResponse()))
                .isInstanceOf(BadCredentialsException.class);

        verify(throttle).recordFailure(eq("x@example.de"), any());
    }

    @Test
    void memberCannotUnlinkGoogle() {
        var response = controller.unlinkGoogle(user(Role.MEMBER));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        verify(google, never()).unlink(any());
    }

    @Test
    void adminWithTotpIsAskedForTheCodeWithoutBeingSignedIn() {
        User admin = user(Role.ADMIN);
        passwordIsCorrectFor(admin);
        when(totp.checkLogin(admin, null)).thenReturn(TotpService.Gate.CODE_REQUIRED);
        var httpResponse = new MockHttpServletResponse();

        var response = controller.login(new LoginRequest(admin.getEmail(), "secret", null),
                new MockHttpServletRequest(), httpResponse);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(((Map<?, ?>) response.getBody()).get("totpRequired")).isEqualTo(true);
        verify(refreshTokens, never()).issue(any());
        verify(throttle, never()).recordSuccess(any());
        assertThat(httpResponse.getHeaders("Set-Cookie")).isEmpty();
    }

    @Test
    void wrongCodeIsAFailedLogin() {
        User admin = user(Role.ADMIN);
        passwordIsCorrectFor(admin);
        when(totp.checkLogin(admin, "000000")).thenReturn(TotpService.Gate.INVALID_CODE);

        assertThatThrownBy(() -> controller.login(new LoginRequest(admin.getEmail(), "secret", "000000"),
                new MockHttpServletRequest(), new MockHttpServletResponse()))
                .isInstanceOf(BadCredentialsException.class);

        verify(throttle).recordFailure(eq(admin.getEmail()), any());
        verify(refreshTokens, never()).issue(any());
    }

    @Test
    void adminWithoutTotpAfterTheTransitionIsSentToSetUp() {
        User admin = user(Role.ADMIN);
        passwordIsCorrectFor(admin);
        when(totp.checkLogin(admin, null)).thenReturn(TotpService.Gate.SETUP_REQUIRED);

        var response = controller.login(new LoginRequest(admin.getEmail(), "secret", null),
                new MockHttpServletRequest(), new MockHttpServletResponse());

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(((Map<?, ?>) response.getBody()).get("totpSetupRequired")).isEqualTo(true);
        verify(refreshTokens, never()).issue(any());
    }

    @Test
    void memberNeverReachesTheSecondFactor() {
        User member = user(Role.MEMBER);
        passwordIsCorrectFor(member);

        assertThatThrownBy(() -> controller.login(new LoginRequest(member.getEmail(), "secret", "123456"),
                new MockHttpServletRequest(), new MockHttpServletResponse()))
                .isInstanceOf(BadCredentialsException.class);
        verify(totp, never()).checkLogin(any(), any());
    }
}
