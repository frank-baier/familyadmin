package de.baier.familyadmin.recipes;

import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserRepository;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import de.baier.familyadmin.exception.ResourceNotFoundException;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Needs the database, like FamilyAdminApplicationTests; every test is rolled back. */
@SpringBootTest
@Transactional
class RecipeCookingServiceTest {

    @Autowired RecipeCookingService cookings;
    @Autowired RecipeRepository recipes;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;

    private User user;
    private UUID recipe;

    @BeforeEach
    void setUp() {
        user = users.findAll().getFirst();
        recipe = recipes.saveAndFlush(Recipe.builder().title("Suppe").rating(new BigDecimal("3.8")).createdBy(user).build()).getId();
    }

    @Test
    void countsOncePerDayAndSkipsDeletedRecipes() {
        cookings.record(List.of(recipe, UUID.randomUUID()), user);
        cookings.record(List.of(recipe), user);

        assertThat(cookings.list(recipe)).singleElement().satisfies(c -> assertThat(c.cookedBy()).isEqualTo(user.getName()));
    }

    @Test
    void onlyAFreshEntryIsRetracted() {
        cookings.record(List.of(recipe), user);
        jdbc.update("UPDATE recipe_cookings SET created_at = NOW() - INTERVAL '1 hour' WHERE recipe_id = ?", recipe);
        cookings.retractRecent(recipe);
        assertThat(cookings.list(recipe)).hasSize(1);

        jdbc.update("UPDATE recipe_cookings SET created_at = NOW() WHERE recipe_id = ?", recipe);
        cookings.retractRecent(recipe);
        assertThat(cookings.list(recipe)).isEmpty();
    }

    @Test
    void aPastDayCanBeAddedOnceButNotTheFuture() {
        LocalDate today = LocalDate.now(java.time.ZoneId.of("Europe/Berlin"));
        cookings.recordOn(recipe, today.minusDays(5), user);
        cookings.recordOn(recipe, today.minusDays(5), user);
        assertThat(cookings.list(recipe)).singleElement().satisfies(c -> assertThat(c.cookedOn()).isEqualTo(today.minusDays(5)));

        assertThatThrownBy(() -> cookings.recordOn(recipe, today.plusDays(1), user)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> cookings.recordOn(UUID.randomUUID(), today, user)).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void retractingTheSessionKeepsADayAddedByHand() {
        LocalDate today = LocalDate.now(java.time.ZoneId.of("Europe/Berlin"));
        cookings.recordOn(recipe, today.minusDays(2), user);
        cookings.record(List.of(recipe), user);
        cookings.retractRecent(recipe);
        assertThat(cookings.list(recipe)).singleElement().satisfies(c -> assertThat(c.cookedOn()).isEqualTo(today.minusDays(2)));
    }

    @Test
    void ratingKeepsTenthsAndItsRange() {
        assertThat(jdbc.queryForObject("SELECT rating FROM recipes WHERE id = ?", BigDecimal.class, recipe)).isEqualByComparingTo("3.8");
        assertThatThrownBy(() -> jdbc.update("UPDATE recipes SET rating = 5.1 WHERE id = ?", recipe))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
