package de.baier.familyadmin.filter;

import de.baier.familyadmin.auth.JwtService;
import de.baier.familyadmin.auth.RecipesScope;
import de.baier.familyadmin.user.AppModule;
import de.baier.familyadmin.user.UserService;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collection;
import java.util.List;

@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserService userService;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        return path.equals("/api/auth/login")
                || path.equals("/api/auth/refresh")
                || path.equals("/api/auth/logout");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        String token = authHeader.substring(7);
        jwtService.validateToken(token).ifPresent(claims -> {
            Object scope = claims.getClaim("scope");
            if (scope != null && !(RecipesScope.CLAIM.equals(scope)
                    && RecipesScope.allows(request.getMethod(), pathOf(request)))) {
                return; // token not meant for this request: treat it as not signed in
            }
            if (SecurityContextHolder.getContext().getAuthentication() == null) {
                UserDetails userDetails = userService.loadUserByUsername(claims.getSubject());
                Collection<? extends GrantedAuthority> authorities = scope == null
                        ? userDetails.getAuthorities() : recipesOnly(userDetails);
                UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                        userDetails, null, authorities);
                auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        });

        filterChain.doFilter(request, response);
    }

    private static String pathOf(HttpServletRequest request) {
        return request.getRequestURI().substring(request.getContextPath().length());
    }

    /** No role and no other module; the recipes only as long as the user still has them. */
    private static List<GrantedAuthority> recipesOnly(UserDetails user) {
        GrantedAuthority module = new SimpleGrantedAuthority(AppModule.authority(RecipesScope.MODULE));
        GrantedAuthority marker = new SimpleGrantedAuthority(RecipesScope.AUTHORITY);
        return user.getAuthorities().contains(module) ? List.of(marker, module) : List.of(marker);
    }
}
