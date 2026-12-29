package de.baier.familyadmin.recipes;

import de.baier.familyadmin.user.User;

   
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record RecipeResponse(
        UUID id,
        String title,
        String description,
        Integer servings,
        Integer prepMinutes,
        Integer cookMinutes,
        Integer totalMinutes,
        String source,
        String sourceUrl,
        BigDecimal rating,
        String difficulty,
        String notes,
        String nutritionalInfo,
        String categories,
        String photoUrl,
        String shareToken,
        Creator createdBy,
        List<IngredientResponse> ingredients,
        List<StepResponse> steps,
        LocalDate lastCookedOn,
        Instant createdAt,
        Instant updatedAt
) {
    /** Name only: recipes are also shown to devices without a full sign-in. */
    public record Creator(UUID id, String name) {
        public static Creator from(User user) {
            return new Creator(user.getId(), user.getName());
        }
    }

    public record IngredientResponse(UUID id, String name, BigDecimal amount, String unit, int position, String section) {
        public static IngredientResponse from(RecipeIngredient i) {
            return new IngredientResponse(i.getId(), i.getName(), i.getAmount(), i.getUnit(), i.getPosition(), i.getSection());
        }
    }

    public record StepResponse(UUID id, String text, int position) {
        public static StepResponse from(RecipeStep s) {
            return new StepResponse(s.getId(), s.getText(), s.getPosition());
        }
    }

    public static RecipeResponse from(Recipe recipe) {
        String photoUrl = recipe.getPhotoData() != null
                ? "/api/recipes/" + recipe.getId() + "/photo"
                : null;
        return new RecipeResponse(
                recipe.getId(),
                recipe.getTitle(),
                recipe.getDescription(),
                recipe.getServings(),
                recipe.getPrepMinutes(),
                recipe.getCookMinutes(),
                recipe.getTotalMinutes(),
                recipe.getSource(),
                recipe.getSourceUrl(),
                recipe.getRating(),
                recipe.getDifficulty(),
                recipe.getNotes(),
                recipe.getNutritionalInfo(),
                recipe.getCategories(),
                photoUrl,
                recipe.getShareToken(),
                Creator.from(recipe.getCreatedBy()),
                recipe.getIngredients().stream().map(IngredientResponse::from).toList(),
                recipe.getSteps().stream().map(StepResponse::from).toList(),
                recipe.getLastCookedOn(),
                recipe.getCreatedAt(),
                recipe.getUpdatedAt()
        );
    }
}
