package de.baier.familyadmin.recipes;

import de.baier.familyadmin.user.User;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.URI;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/recipes")
@RequiredArgsConstructor
public class RecipeController {

    private final RecipeService           recipeService;
    private final PaprikaImportService    paprikaImportService;
    private final RecipeUrlImportService  recipeUrlImportService;
    private final RecipeCompanionService  recipeCompanionService;
    private final RecipeCookingService    recipeCookingService;

    record RecipePage(List<RecipeResponse> content, int page, int totalPages, boolean hasNext) {}
    record UrlImportRequest(@NotBlank String url) {}
    record CookSessionRequest(@NotEmpty @Size(max = 30) List<@NotNull UUID> recipeIds,
                              @Size(max = 30) List<@NotNull UUID> removedIds) {}
    record RatingRequest(@DecimalMin("1") @DecimalMax("5") @Digits(integer = 1, fraction = 1) BigDecimal rating) {}
    record CookingsRequest(@NotEmpty @Size(max = 30) List<@NotNull UUID> recipeIds) {}
    record CookingDayRequest(@NotNull java.time.LocalDate cookedOn) {}

    @GetMapping
    public ResponseEntity<RecipePage> getAll(
            @RequestParam(defaultValue = "0")  int page,
            @RequestParam(defaultValue = "24") int size) {
        Page<Recipe> result = recipeService.getAll(page, size);
        return ResponseEntity.ok(new RecipePage(
                result.getContent().stream().map(RecipeResponse::from).toList(),
                result.getNumber(),
                result.getTotalPages(),
                result.hasNext()
        ));
    }

    @GetMapping("/search")
    public ResponseEntity<List<RecipeResponse>> search(@RequestParam String q) {
        return ResponseEntity.ok(recipeService.search(q).stream().map(RecipeResponse::from).toList());
    }

    @GetMapping("/{id}")
    public ResponseEntity<RecipeResponse> getById(@PathVariable UUID id) {
        return ResponseEntity.ok(RecipeResponse.from(recipeService.getById(id)));
    }

    @PostMapping
    public ResponseEntity<RecipeResponse> create(@Valid @RequestBody RecipeRequest request,
                                                  @AuthenticationPrincipal User currentUser) {
        var recipe = recipeService.createRecipe(request, currentUser);
        return ResponseEntity
                .created(URI.create("/api/recipes/" + recipe.getId()))
                .body(RecipeResponse.from(recipe));
    }

    @PutMapping("/{id}")
    public ResponseEntity<RecipeResponse> update(@PathVariable UUID id,
                                                  @Valid @RequestBody RecipeRequest request,
                                                  @AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(RecipeResponse.from(recipeService.updateRecipe(id, request, currentUser)));
    }

    @PatchMapping("/{id}/rating")
    public ResponseEntity<RecipeResponse> updateRating(@PathVariable UUID id,
                                                         @Valid @RequestBody RatingRequest request,
                                                         @AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(RecipeResponse.from(recipeService.updateRating(id, request.rating(), currentUser)));
    }

    /** Recipes cooked together with this one last time. */
    @GetMapping("/{id}/companions")
    public ResponseEntity<List<RecipeCompanionService.Companion>> getCompanions(@PathVariable UUID id) {
        return ResponseEntity.ok(recipeCompanionService.getCompanions(id));
    }

    /** Remembers the recipes of the current cook session as belonging together. */
    @PutMapping("/cook-session")
    public ResponseEntity<Void> saveCookSession(@Valid @RequestBody CookSessionRequest request) {
        recipeCompanionService.saveSession(request.recipeIds(),
                request.removedIds() == null ? List.of() : request.removedIds());
        return ResponseEntity.noContent().build();
    }

    /** When this recipe was cooked, latest first. */
    @GetMapping("/{id}/cookings")
    public ResponseEntity<List<RecipeCookingService.Cooking>> getCookings(@PathVariable UUID id) {
        return ResponseEntity.ok(recipeCookingService.list(id));
    }

    /** These recipes are being cooked today. */
    @PostMapping("/cookings")
    public ResponseEntity<Void> recordCookings(@Valid @RequestBody CookingsRequest request,
                                               @AuthenticationPrincipal User currentUser) {
        recipeCookingService.record(request.recipeIds(), currentUser);
        return ResponseEntity.noContent().build();
    }

    /** A day it was cooked without "Kochen" being pressed. */
    @PostMapping("/{id}/cookings")
    public ResponseEntity<Void> addCooking(@PathVariable UUID id, @Valid @RequestBody CookingDayRequest request,
                                           @AuthenticationPrincipal User currentUser) {
        recipeCookingService.recordOn(id, request.cookedOn(), currentUser);
        return ResponseEntity.noContent().build();
    }

    /** Undoes an entry of the last minutes, when the recipe is taken out of the session again. */
    @DeleteMapping("/{id}/cookings/recent")
    public ResponseEntity<Void> retractCooking(@PathVariable UUID id) {
        recipeCookingService.retractRecent(id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}/cookings/{cookingId}")
    public ResponseEntity<Void> deleteCooking(@PathVariable UUID id, @PathVariable UUID cookingId) {
        recipeCookingService.delete(id, cookingId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/share")
    public ResponseEntity<RecipeResponse> enableSharing(@PathVariable UUID id) {
        return ResponseEntity.ok(RecipeResponse.from(recipeService.enableSharing(id)));
    }

    @DeleteMapping("/{id}/share")
    public ResponseEntity<RecipeResponse> disableSharing(@PathVariable UUID id) {
        return ResponseEntity.ok(RecipeResponse.from(recipeService.disableSharing(id)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id,
                                       @AuthenticationPrincipal User currentUser) {
        recipeService.deleteRecipe(id, currentUser);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/import/paprika")
    public ResponseEntity<List<PaprikaImportService.ImportResult>> importPaprika(
            @RequestParam("file") MultipartFile file,
            @AuthenticationPrincipal User currentUser) throws IOException {
        return ResponseEntity.ok(paprikaImportService.importPaprikaFile(file, currentUser));
    }

    @PostMapping("/import/web")
    public ResponseEntity<PaprikaImportService.ImportResult> importFromWeb(
            @Valid @RequestBody UrlImportRequest request,
            @AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(recipeUrlImportService.importFromUrl(request.url(), currentUser));
    }
}
