package de.baier.familyadmin.user;

import de.baier.familyadmin.auth.RecipeSessionService;
import de.baier.familyadmin.auth.RefreshTokenService;
import de.baier.familyadmin.auth.RegisterRequest;
import de.baier.familyadmin.auth.ResetPasswordRequest;
import de.baier.familyadmin.documents.DocumentService;
import de.baier.familyadmin.recipes.RecipePhotoScheduler;
import de.baier.familyadmin.recipes.RecipeRepository;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminController {

    private final UserService             userService;
    private final RecipePhotoScheduler    recipePhotoScheduler;
    private final RecipeRepository        recipeRepository;
    private final DocumentService         documentService;
    private final RefreshTokenService     refreshTokenService;
    private final RecipeSessionService    recipeSessionService;

    @PostMapping("/users")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<UserResponse> createUser(@Valid @RequestBody RegisterRequest request) {
        var user = userService.createUser(request.name(), request.email(), request.password(), Role.MEMBER);
        if (request.modules() != null) user = userService.setModules(user.getId(), request.modules());
        return ResponseEntity
                .created(URI.create("/api/admin/users/" + user.getId()))
                .body(UserResponse.from(user));
    }

    @GetMapping("/users")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<List<UserResponse>> listUsers() {
        List<UserResponse> users = userService.findAll().stream()
                .map(UserResponse::from)
                .toList();
        return ResponseEntity.ok(users);
    }

    @PutMapping("/users/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<UserResponse> updateUser(@PathVariable UUID id,
                                                   @Valid @RequestBody UpdateUserRequest request) {
        var user = userService.updateUser(id, request.name(), request.email(), request.role());
        if (request.modules() != null) user = userService.setModules(id, request.modules());
        return ResponseEntity.ok(UserResponse.from(user));
    }

    @DeleteMapping("/users/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteUser(@PathVariable UUID id) {
        userService.deleteUser(id);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/users/{id}/password")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> resetPassword(@PathVariable UUID id,
                                              @Valid @RequestBody ResetPasswordRequest request) {
        userService.resetPassword(id, request.newPassword());
        // A new password also locks out lost devices
        refreshTokenService.revokeAll(userService.findById(id));
        recipeSessionService.revokeAll(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/recipes/photo-stats")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<RecipePhotoStats> getRecipePhotoStats() {
        long total        = recipeRepository.count();
        long withoutPhoto = recipeRepository.countByPhotoDataIsNull();
        List<MissingRecipe> missing = recipeRepository.findByPhotoDataIsNull().stream()
                .map(r -> new MissingRecipe(r.getId().toString(), r.getTitle()))
                .toList();
        return ResponseEntity.ok(new RecipePhotoStats(total, total - withoutPhoto, withoutPhoto, missing));
    }

    @PostMapping("/recipes/fetch-photos")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<RecipePhotoScheduler.FetchResult> triggerRecipePhotoFetch() {
        return ResponseEntity.ok(recipePhotoScheduler.runFetchJob());
    }

    @PostMapping("/documents/reindex-unindexed")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<ReindexResult> reindexUnindexed() {
        int queued = documentService.countUnindexed();
        documentService.reindexAllUnindexedAsync();
        return ResponseEntity.accepted().body(new ReindexResult(queued));
    }

    record RecipePhotoStats(long total, long withPhoto, long withoutPhoto, List<MissingRecipe> missingRecipes) {}
    record MissingRecipe(String id, String title) {}
    record ReindexResult(int queued) {}
}
