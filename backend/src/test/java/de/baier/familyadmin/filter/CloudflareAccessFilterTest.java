package de.baier.familyadmin.filter;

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
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.Date;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class CloudflareAccessFilterTest {

    private static final String ISSUER = "https://family.cloudflareaccess.com";
    private static final String AUD = "aud-123";

    private static RSAKey key;
    private static RSAKey otherKey;
    private static CloudflareAccessFilter filter;

    @BeforeAll
    static void setUp() throws Exception {
        key = new RSAKeyGenerator(2048).keyID("k1").generate();
        otherKey = new RSAKeyGenerator(2048).keyID("k1").generate();
        filter = new CloudflareAccessFilter(
                List.of("/actuator/health", "/api/public/**"),
                CloudflareAccessFilter.processor(new ImmutableJWKSet<>(new JWKSet(key.toPublicJWK())), ISSUER, AUD));
    }

    private static String token(RSAKey signWith, String issuer, String aud, long expiresInSeconds) throws Exception {
        Date now = new Date();
        JWTClaimsSet claims = new JWTClaimsSet.Builder()
                .issuer(issuer).audience(aud).subject("user-1").claim("email", "a@x.de")
                .issueTime(now).expirationTime(new Date(now.getTime() + expiresInSeconds * 1000))
                .build();
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256)
                .keyID(signWith.getKeyID()).type(JOSEObjectType.JWT).build(), claims);
        jwt.sign(new RSASSASigner(signWith));
        return jwt.serialize();
    }

    private static MockHttpServletResponse run(MockHttpServletRequest request) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, new MockFilterChain());
        return response;
    }

    private static MockHttpServletRequest get(String path) {
        MockHttpServletRequest r = new MockHttpServletRequest("GET", path);
        r.setRequestURI(path);
        return r;
    }

    @Test
    void letsAValidTokenThrough() throws Exception {
        MockHttpServletRequest r = get("/api/tasks/");
        r.addHeader(CloudflareAccessFilter.HEADER, token(key, ISSUER, AUD, 300));
        assertThat(run(r).getStatus()).isEqualTo(200);
    }

    @Test
    void acceptsTheAccessCookieToo() throws Exception {
        MockHttpServletRequest r = get("/api/tasks/");
        r.setCookies(new Cookie(CloudflareAccessFilter.COOKIE, token(key, ISSUER, AUD, 300)));
        assertThat(run(r).getStatus()).isEqualTo(200);
    }

    @Test
    void rejectsAMissingToken() throws Exception {
        assertThat(run(get("/api/tasks/")).getStatus()).isEqualTo(403);
    }

    @Test
    void rejectsWrongSignatureAudienceIssuerOrExpiry() throws Exception {
        for (String t : List.of(
                token(otherKey, ISSUER, AUD, 300),
                token(key, ISSUER, "other-app", 300),
                token(key, "https://evil.cloudflareaccess.com", AUD, 300),
                token(key, ISSUER, AUD, -3600))) {
            MockHttpServletRequest r = get("/api/tasks/");
            r.addHeader(CloudflareAccessFilter.HEADER, t);
            assertThat(run(r).getStatus()).as(t).isEqualTo(403);
        }
    }

    @Test
    void bypassPathsNeedNoToken() throws Exception {
        assertThat(run(get("/actuator/health")).getStatus()).isEqualTo(200);
        assertThat(run(get("/api/public/recipes/abc/photo")).getStatus()).isEqualTo(200);
    }

    @Test
    void offByDefaultLetsEverythingThrough() throws Exception {
        CloudflareAccessFilter off = new CloudflareAccessFilter(false, "", "", "");
        MockHttpServletResponse response = new MockHttpServletResponse();
        off.doFilter(get("/api/tasks/"), response, new MockFilterChain());
        assertThat(response.getStatus()).isEqualTo(200);
    }
}
