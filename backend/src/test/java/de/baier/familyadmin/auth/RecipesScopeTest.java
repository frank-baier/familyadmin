package de.baier.familyadmin.auth;

import de.baier.familyadmin.filter.JwtAuthFilter;
import de.baier.familyadmin.user.Role;
import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserService;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RecipesScopeTest {

    private static final String ID = "/api/recipes/" + UUID.randomUUID();

    private final JwtService jwt = new JwtService("x".repeat(64), 900_000);
    private final UserService users = mock(UserService.class);
    private final JwtAuthFilter filter = new JwtAuthFilter(jwt, users);
    private final User admin = User.builder().id(UUID.randomUUID()).email("a@x.de").name("A").role(Role.ADMIN).build();

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        when(users.loadUserByUsername("a@x.de")).thenReturn(admin);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private Authentication authenticate(String token, String method, String path) throws Exception {
        SecurityContextHolder.clearContext();
        MockHttpServletRequest request = new MockHttpServletRequest(method, path);
        request.setServletPath(path);
        request.addHeader("Authorization", "Bearer " + token);
        filter.doFilter(request, new MockHttpServletResponse(), new MockFilterChain());
        return SecurityContextHolder.getContext().getAuthentication();
    }

    @Test
    void recipesTokenMayDoEverythingInTheRecipesWithoutRoleOrOtherModulesEvenForAnAdmin() throws Exception {
        String token = jwt.generateRecipesToken(admin);
        String[][] allowed = {
                {"GET", "/api/recipes"}, {"GET", "/api/recipes/search"}, {"GET", ID}, {"GET", ID + "/companions"},
                {"POST", "/api/recipes"}, {"PUT", ID}, {"DELETE", ID}, {"PATCH", ID + "/rating"},
                {"POST", ID + "/share"}, {"DELETE", ID + "/share"}, {"POST", ID + "/photo"},
                {"POST", "/api/recipes/import/web"}, {"POST", "/api/recipes/import/paprika"},
                {"PUT", "/api/recipes/cook-session"}, {"GET", "/api/meal-plan"},
                {"PUT", "/api/meal-plan/2026-12-26/DINNER"}, {"DELETE", "/api/meal-plan/2026-12-26/DINNER"},
                {"GET", "/api/auth/me"},
        };
        for (String[] r : allowed) {
            Authentication auth = authenticate(token, r[0], r[1]);
            assertThat(auth).as(r[0] + " " + r[1]).isNotNull();
            assertThat(auth.getAuthorities()).extracting(GrantedAuthority::getAuthority)
                    .containsExactlyInAnyOrder("SCOPE_recipes", "MODULE_recipes");
        }
    }

    @Test
    void recipesTokenIsIgnoredForEverythingElse() throws Exception {
        String token = jwt.generateRecipesToken(admin);
        String[][] refused = {
                {"GET", "/api/documents"}, {"GET", "/api/documents/tax"}, {"GET", "/api/portfolios"}, {"GET", "/api/trips"},
                {"GET", "/api/tasks"}, {"GET", "/api/notes"}, {"GET", "/api/profile"}, {"PUT", "/api/profile"},
                {"GET", "/api/admin/users"}, {"POST", "/api/auth/logout-all"}, {"POST", "/api/auth/google/link"},
                {"GET", "/api/recipes/../documents"}, {"GET", "/api/recipes/%2e%2e/documents"},
                {"GET", "/api/recipes;/../documents"}, {"GET", "/api/recipesx"},
        };
        for (String[] r : refused) assertThat(authenticate(token, r[0], r[1])).as(r[0] + " " + r[1]).isNull();
    }

    @Test
    void recipesTokenLosesAccessWithTheModule() throws Exception {
        admin.setRole(Role.MEMBER);
        admin.setModules(List.of("travel"));
        assertThat(authenticate(jwt.generateRecipesToken(admin), "GET", "/api/recipes").getAuthorities())
                .extracting(GrantedAuthority::getAuthority).containsExactly("SCOPE_recipes");
    }

    @Test
    void normalTokenKeepsFullAccess() throws Exception {
        assertThat(authenticate(jwt.generateAccessToken(admin), "GET", "/api/documents").getAuthorities())
                .extracting(GrantedAuthority::getAuthority).contains("ROLE_ADMIN", "MODULE_documents");
    }
}
