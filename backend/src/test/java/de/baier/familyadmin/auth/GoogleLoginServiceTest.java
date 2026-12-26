package de.baier.familyadmin.auth;

import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserRepository;

import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class GoogleLoginServiceTest {

    private static final String CLIENT_ID = "123.apps.googleusercontent.com";
    private static RSAKey key;
    private static RSAKey otherKey;

    private final Map<UUID, User> db = new HashMap<>();
    private GoogleLoginService service;
    private User frank;

    @BeforeAll
    static void keys() throws Exception {
        key = new RSAKeyGenerator(2048).keyID("g1").generate();
        otherKey = new RSAKeyGenerator(2048).keyID("g1").generate();
    }

    @BeforeEach
    void setUp() {
        UserRepository repo = mock(UserRepository.class);
        when(repo.findByGoogleSub(anyString())).thenAnswer(i -> db.values().stream()
                .filter(u -> i.getArgument(0).equals(u.getGoogleSub())).findFirst());
        when(repo.findByEmailIgnoreCase(anyString())).thenAnswer(i -> db.values().stream()
                .filter(u -> u.getEmail().equalsIgnoreCase(i.getArgument(0))).findFirst());
        when(repo.findById(any())).thenAnswer(i -> Optional.ofNullable(db.get(i.<UUID>getArgument(0))));
        when(repo.save(any(User.class))).thenAnswer(i -> {
            User u = i.getArgument(0);
            db.put(u.getId(), u);
            return u;
        });

        frank = User.builder().id(UUID.randomUUID()).email("frank@example.ch").name("Frank").password("x").build();
        db.put(frank.getId(), frank);

        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier(CLIENT_ID, new ImmutableJWKSet<>(new JWKSet(key.toPublicJWK())));
        service = new GoogleLoginService(verifier, repo);
    }

    private static String token(RSAKey signWith, String iss, String aud, String sub, String email,
                                boolean verified, long expiresInSeconds) throws Exception {
        Date now = new Date();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issuer(iss).audience(aud).subject(sub)
                .claim("email", email).claim("email_verified", verified).claim("name", "Frank")
                .issueTime(now).expirationTime(new Date(now.getTime() + expiresInSeconds * 1000))
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256)
                .keyID(signWith.getKeyID()).type(JOSEObjectType.JWT).build(), claims);
        jwt.sign(new RSASSASigner(signWith));
        return jwt.serialize();
    }

    private static String good(String sub, String email) throws Exception {
        return token(key, "https://accounts.google.com", CLIENT_ID, sub, email, true, 300);
    }

    @Test
    void verifiedMatchingEmailLogsInAndLinks() throws Exception {
        assertThat(service.login(good("g-1", "Frank@Example.ch"))).contains(frank);
        assertThat(frank.getGoogleSub()).isEqualTo("g-1");
    }

    @Test
    void linkedAccountLogsInWhateverItsEmail() throws Exception {
        frank.setGoogleSub("g-1");
        assertThat(service.login(good("g-1", "frank.private@gmail.com"))).contains(frank);
    }

    @Test
    void unknownGoogleAccountGetsNoUser() throws Exception {
        assertThat(service.login(good("g-9", "stranger@gmail.com"))).isEmpty();
    }

    @Test
    void emailMatchDoesNotTakeOverAnAccountLinkedToAnotherGoogleAccount() throws Exception {
        frank.setGoogleSub("g-1");
        assertThat(service.login(good("g-2", "frank@example.ch"))).isEmpty();
        assertThat(frank.getGoogleSub()).isEqualTo("g-1");
    }

    @Test
    void rejectsBadTokens() throws Exception {
        String[] bad = {
                token(otherKey, "https://accounts.google.com", CLIENT_ID, "g-1", "frank@example.ch", true, 300),
                token(key, "https://accounts.google.com", "other-client", "g-1", "frank@example.ch", true, 300),
                token(key, "https://evil.example.com", CLIENT_ID, "g-1", "frank@example.ch", true, 300),
                token(key, "https://accounts.google.com", CLIENT_ID, "g-1", "frank@example.ch", false, 300),
                token(key, "https://accounts.google.com", CLIENT_ID, "g-1", "frank@example.ch", true, -3600),
                "not-a-jwt",
        };
        for (String t : bad) {
            assertThat(service.login(t)).as(t).isEmpty();
        }
        assertThat(frank.getGoogleSub()).isNull();
    }

    @Test
    void linkFromProfileAcceptsADifferentEmailButNotATakenAccount() throws Exception {
        assertThat(service.link(frank, good("g-1", "frank.private@gmail.com")))
                .isEqualTo(GoogleLoginService.LinkResult.LINKED);
        assertThat(db.get(frank.getId()).getGoogleSub()).isEqualTo("g-1");

        User petra = User.builder().id(UUID.randomUUID()).email("petra@example.ch").name("Petra").password("x").build();
        db.put(petra.getId(), petra);
        assertThat(service.link(petra, good("g-1", "frank.private@gmail.com")))
                .isEqualTo(GoogleLoginService.LinkResult.TAKEN);
        assertThat(service.link(petra, "garbage")).isEqualTo(GoogleLoginService.LinkResult.INVALID_TOKEN);
    }

    @Test
    void disabledWithoutClientId() throws Exception {
        GoogleIdTokenVerifier off = new GoogleIdTokenVerifier("");
        assertThat(off.isEnabled()).isFalse();
        assertThat(off.verify(good("g-1", "frank@example.ch"))).isEmpty();
    }
}
