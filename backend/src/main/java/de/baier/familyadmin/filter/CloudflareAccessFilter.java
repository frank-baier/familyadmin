package de.baier.familyadmin.filter;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.proc.ConfigurableJWTProcessor;
import com.nimbusds.jwt.proc.DefaultJWTClaimsVerifier;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.util.AntPathMatcher;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.MalformedURLException;
import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

/**
 * Second check behind Cloudflare Access: every request must carry the token Access signed for
 * this application ({@code Cf-Access-Jwt-Assertion}), so a way around Cloudflare never reaches the
 * app. Signature (Access's published keys), issuer, audience and expiry are verified. Service
 * tokens (Mac sync script, iOS Shortcut) get such a token from Access too. Paths Access lets
 * through without login (webhooks, shared recipes) are listed in {@code bypass-paths} and must
 * match the bypass policies in Cloudflare. Off unless {@code app.cloudflare.access.enabled}.
 */
@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class CloudflareAccessFilter extends OncePerRequestFilter {

    static final String HEADER = "Cf-Access-Jwt-Assertion";
    static final String COOKIE = "CF_Authorization";

    private static final AntPathMatcher PATHS = new AntPathMatcher();

    private final boolean enabled;
    private final List<String> bypassPaths;
    private final ConfigurableJWTProcessor<SecurityContext> processor;

    @Autowired
    public CloudflareAccessFilter(
            @Value("${app.cloudflare.access.enabled:false}") boolean enabled,
            @Value("${app.cloudflare.access.team-domain:}") String teamDomain,
            @Value("${app.cloudflare.access.aud:}") String aud,
            @Value("${app.cloudflare.access.bypass-paths:}") String bypassPaths) throws MalformedURLException {
        this.enabled = enabled;
        this.bypassPaths = Arrays.stream(bypassPaths.split(","))
                .map(String::trim).filter(StringUtils::hasText).toList();
        if (!enabled) {
            this.processor = null;
            return;
        }
        if (!StringUtils.hasText(teamDomain) || !StringUtils.hasText(aud)) {
            throw new IllegalStateException(
                    "Cloudflare Access is enabled but CF_TEAM_DOMAIN or CF_ACCESS_AUD is missing");
        }
        String issuer = "https://" + teamDomain.replaceFirst("^https?://", "").replaceAll("/+$", "");
        JWKSource<SecurityContext> keys = JWKSourceBuilder
                .create(URI.create(issuer + "/cdn-cgi/access/certs").toURL())
                .build();
        this.processor = processor(keys, issuer, aud);
        log.info("Cloudflare Access check on for {} (bypass: {})", issuer, this.bypassPaths);
    }

    /** For tests: a processor with fixed keys instead of Access's published ones. */
    CloudflareAccessFilter(List<String> bypassPaths, ConfigurableJWTProcessor<SecurityContext> processor) {
        this.enabled = true;
        this.bypassPaths = bypassPaths;
        this.processor = processor;
    }

    static ConfigurableJWTProcessor<SecurityContext> processor(JWKSource<SecurityContext> keys,
                                                               String issuer, String aud) {
        DefaultJWTProcessor<SecurityContext> p = new DefaultJWTProcessor<>();
        p.setJWSKeySelector(new JWSVerificationKeySelector<>(JWSAlgorithm.RS256, keys));
        p.setJWTClaimsSetVerifier(new DefaultJWTClaimsVerifier<>(
                aud,
                new JWTClaimsSet.Builder().issuer(issuer).build(),
                Set.of("exp", "iat")));
        return p;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if (!enabled) return true;
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return bypassPaths.stream().anyMatch(p -> PATHS.match(p, path));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String token = token(request);
        if (token == null) {
            deny(response, "missing");
            return;
        }
        try {
            processor.process(token, null);
        } catch (Exception e) {
            log.warn("Cloudflare Access token rejected for {}: {}", request.getRequestURI(), e.getMessage());
            deny(response, "invalid");
            return;
        }
        chain.doFilter(request, response);
    }

    private static String token(HttpServletRequest request) {
        String header = request.getHeader(HEADER);
        if (StringUtils.hasText(header)) return header.trim();
        if (request.getCookies() != null) {
            for (Cookie c : request.getCookies()) {
                if (COOKIE.equals(c.getName()) && StringUtils.hasText(c.getValue())) return c.getValue();
            }
        }
        return null;
    }

    private static void deny(HttpServletResponse response, String why) throws IOException {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"Cloudflare Access token " + why + "\"}");
    }
}
