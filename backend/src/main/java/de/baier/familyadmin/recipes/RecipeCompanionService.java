package de.baier.familyadmin.recipes;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

/** Remembers which recipes were cooked together, shared by the whole family. */
@Service
@RequiredArgsConstructor
@Transactional
public class RecipeCompanionService {

    public record Companion(UUID id, String title) {}

    private final JdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public List<Companion> getCompanions(UUID recipeId) {
        return jdbc.query("""
                SELECT r.id, r.title FROM recipe_companions c
                JOIN recipes r ON r.id = c.companion_id
                WHERE c.recipe_id = ? ORDER BY c.position, r.title""",
                (rs, i) -> new Companion(rs.getObject("id", UUID.class), rs.getString("title")), recipeId);
    }

    /**
     * Makes the given recipes companions of each other, replacing what each of them had before.
     * A single recipe therefore forgets its companions.
     *
     * @param removedIds recipes taken out of the session: they no longer belong to the given ones
     */
    public void saveSession(List<UUID> recipeIds, List<UUID> removedIds) {
        List<UUID> ids = List.copyOf(new LinkedHashSet<>(recipeIds));
        for (UUID id : ids) {
            jdbc.update("DELETE FROM recipe_companions WHERE recipe_id = ?", id);
            for (UUID removed : removedIds) {
                jdbc.update("DELETE FROM recipe_companions WHERE recipe_id = ? AND companion_id = ?", removed, id);
            }
        }
        for (UUID id : ids) {
            for (int i = 0; i < ids.size(); i++) {
                if (ids.get(i).equals(id)) continue;
                // Selecting from recipes skips ones deleted in the meantime
                jdbc.update("""
                        INSERT INTO recipe_companions (recipe_id, companion_id, position)
                        SELECT a.id, b.id, ? FROM recipes a, recipes b WHERE a.id = ? AND b.id = ?
                        ON CONFLICT DO NOTHING""", i, id, ids.get(i));
            }
        }
    }
}
