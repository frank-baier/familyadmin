package de.baier.familyadmin.recipes;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;

import java.math.BigDecimal;
import java.util.List;

public record RecipeRequest(
        @NotBlank String title,
        String description,
        Integer servings,
        Integer prepMinutes,
        Integer cookMinutes,
        Integer totalMinutes,
        String source,
        String sourceUrl,
        @DecimalMin("1") @DecimalMax("5") @Digits(integer = 1, fraction = 1) BigDecimal rating,
        String difficulty,
        String notes,
        String nutritionalInfo,
        String categories,
        List<IngredientRequest> ingredients,
        List<StepRequest> steps
) {}
