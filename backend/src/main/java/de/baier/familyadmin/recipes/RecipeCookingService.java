package de.baier.familyadmin.recipes;

import de.baier.familyadmin.exception.ResourceNotFoundException;
import de.baier.familyadmin.user.User;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

/** When a recipe was cooked: one entry per recipe and day, made when it joins a cook session. */
@Service
@RequiredArgsConstructor
@Transactional
public class RecipeCookingService {

    private static final ZoneId ZONE = ZoneId.of("Europe/Berlin");

    public record Cooking(UUID id, LocalDate cookedOn, String cookedBy) {}

    private final JdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public List<Cooking> list(UUID recipeId) {
        return jdbc.query("""
                SELECT c.id, c.cooked_on, u.name FROM recipe_cookings c
                LEFT JOIN users u ON u.id = c.cooked_by
                WHERE c.recipe_id = ? ORDER BY c.cooked_on DESC""",
                (rs, i) -> new Cooking(rs.getObject("id", UUID.class), rs.getObject("cooked_on", LocalDate.class),
                        rs.getString("name")), recipeId);
    }

    public void record(List<UUID> recipeIds, User user) {
        for (UUID id : recipeIds) {
            // Selecting from recipes skips ones deleted in the meantime
            jdbc.update("""
                    INSERT INTO recipe_cookings (recipe_id, cooked_on, cooked_by)
                    SELECT id, ?, ? FROM recipes WHERE id = ?
                    ON CONFLICT DO NOTHING""", LocalDate.now(ZONE), user.getId(), id);
        }
    }

    /** Added by hand afterwards ("Kochen" was forgotten): any past day, once per day. */
    public void recordOn(UUID recipeId, LocalDate day, User user) {
        LocalDate today = LocalDate.now(ZONE);
        if (day.isAfter(today)) throw new IllegalArgumentException("Der Tag liegt in der Zukunft.");
        if (day.isBefore(today.minusYears(30))) throw new IllegalArgumentException("Der Tag liegt zu weit zurück.");
        int added = jdbc.update("""
                INSERT INTO recipe_cookings (recipe_id, cooked_on, cooked_by)
                SELECT id, ?, ? FROM recipes WHERE id = ?
                ON CONFLICT DO NOTHING""", day, user.getId(), recipeId);
        if (added == 0 && jdbc.queryForObject("SELECT COUNT(*) FROM recipes WHERE id = ?", Integer.class, recipeId) == 0) {
            throw new ResourceNotFoundException("Recipe not found");
        }
    }

    /** Taken out of the session soon after joining it: it was not cooked after all. Only today's
     *  entry goes: a past day added by hand in the meantime stays. */
    public void retractRecent(UUID recipeId) {
        jdbc.update("DELETE FROM recipe_cookings WHERE recipe_id = ? AND cooked_on = ? AND created_at > NOW() - INTERVAL '15 minutes'",
                recipeId, LocalDate.now(ZONE));
    }

    public void delete(UUID recipeId, UUID cookingId) {
        jdbc.update("DELETE FROM recipe_cookings WHERE recipe_id = ? AND id = ?", recipeId, cookingId);
    }
}
