package de.baier.familyadmin.auth;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.ConfigurableJWTProcessor;
import com.nimbusds.jwt.proc.DefaultJWTClaimsVerifier;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.net.MalformedURLException;
import java.net.URI;
import java.util.Optional;
import java.util.Set;

/**
 * Verifies the ID token Google Identity Services hands the login page: RS256 signature against
 * Google's published keys, issuer, audience = our OAuth client ID, expiry, and a verified e-mail.
 * Returns empty for anything else; never throws to the caller.
 */
@Component
public class GoogleIdTokenVerifier {

    static final String JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
    private static final Set<String> ISSUERS = Set.of("accounts.google.com", "https://accounts.google.com");

    /** What we take from a verified token: Google's stable account ID and the account's e-mail. */
    public record GoogleIdentity(String subject, String email, String name) {}

    private final String clientId;
    private final ConfigurableJWTProcessor<SecurityContext> processor;

    @Autowired
    public GoogleIdTokenVerifier(@Value("${app.auth.google.client-id:}") String clientId) throws MalformedURLException {
        this(clientId, StringUtils.hasText(clientId)
                ? JWKSourceBuilder.<SecurityContext>create(URI.create(JWKS_URL).toURL()).build()
                : null);
    }

    GoogleIdTokenVerifier(String clientId, JWKSource<SecurityContext> keys) {
        this.clientId = clientId;
        if (keys == null) {
            this.processor = null;
            return;
        }
        DefaultJWTProcessor<SecurityContext> p = new DefaultJWTProcessor<>();
        p.setJWSKeySelector(new JWSVerificationKeySelector<>(JWSAlgorithm.RS256, keys));
        p.setJWTClaimsSetVerifier(new DefaultJWTClaimsVerifier<>(
                clientId, null, Set.of("iss", "sub", "exp", "iat", "email")));
        this.processor = p;
    }

    public boolean isEnabled() {
        return processor != null;
    }

    public String clientId() {
        return isEnabled() ? clientId : null;
    }

    public Optional<GoogleIdentity> verify(String idToken) {
        if (!isEnabled() || !StringUtils.hasText(idToken)) return Optional.empty();
        try {
            JWTClaimsSet claims = processor.process(idToken, null);
            if (!ISSUERS.contains(claims.getIssuer())) return Optional.empty();
            if (!Boolean.TRUE.equals(claims.getBooleanClaim("email_verified"))) return Optional.empty();
            return Optional.of(new GoogleIdentity(
                    claims.getSubject(), claims.getStringClaim("email"), claims.getStringClaim("name")));
        } catch (Exception e) {
            return Optional.empty();
        }
    }
}
