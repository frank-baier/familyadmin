package de.baier.familyadmin.recipes;

import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserRepository;

import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Needs the database, like FamilyAdminApplicationTests; every test is rolled back. */
@SpringBootTest
@Transactional
class RecipeSearchTest {

    @Autowired RecipeService service;
    @Autowired RecipeRepository recipes;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired EntityManager em;

    private User user;

    @BeforeEach
    void setUp() {
        user = users.findAll().getFirst();
    }

    private UUID recipe(String title, String... ingredients) {
        Recipe r = Recipe.builder().title(title).createdBy(user).build();
        for (int i = 0; i < ingredients.length; i++) {
            r.getIngredients().add(RecipeIngredient.builder().recipe(r).name(ingredients[i]).position(i).build());
        }
        return recipes.saveAndFlush(r).getId();
    }

    private List<String> titles(String query) {
        em.clear();
        return service.search(query).stream().map(Recipe::getTitle).toList();
    }

    @Test
    void findsByIngredientWithTitleHitsFirst() {
        recipe("ZZ Lasagne", "500 g Rinderhackfleisch", "Tomaten");
        recipe("ZZ Hackfleischbällchen", "Ei");
        recipe("ZZ Gemüsesuppe", "Karotten");

        assertThat(titles("hackFLEISCH")).containsExactly("ZZ Hackfleischbällchen", "ZZ Lasagne");
    }

    @Test
    void wildcardsAreTakenLiterally() {
        recipe("ZZ Kuchen", "Zucker");
        recipe("ZZ Bowle", "100% Saft");

        assertThat(titles("%")).containsExactly("ZZ Bowle");
        assertThat(titles("_")).isEmpty();
    }

    @Test
    void carriesTheLastCookedDay() {
        UUID id = recipe("ZZ Risotto", "Reis");
        assertThat(recipes.findById(id).orElseThrow().getLastCookedOn()).isNull();

        jdbc.update("INSERT INTO recipe_cookings (recipe_id, cooked_on) VALUES (?, ?), (?, ?)",
                id, LocalDate.of(2026, 3, 1), id, LocalDate.of(2026, 11, 20));
        em.clear();
        assertThat(recipes.findById(id).orElseThrow().getLastCookedOn()).isEqualTo(LocalDate.of(2026, 11, 20));
    }
}
