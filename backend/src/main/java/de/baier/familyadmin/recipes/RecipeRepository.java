package de.baier.familyadmin.recipes;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RecipeRepository extends JpaRepository<Recipe, UUID> {
    /** Title or any ingredient contains the pattern (already escaped, with % around it);
     *  title hits first, then alphabetical. */
    @Query("""
            SELECT r FROM Recipe r
            WHERE LOWER(r.title) LIKE :pattern ESCAPE '\\'
               OR EXISTS (SELECT 1 FROM RecipeIngredient i WHERE i.recipe = r AND LOWER(i.name) LIKE :pattern ESCAPE '\\')
            ORDER BY CASE WHEN LOWER(r.title) LIKE :pattern ESCAPE '\\' THEN 0 ELSE 1 END, r.title, r.id""")
    List<Recipe> searchByTitleOrIngredient(@Param("pattern") String pattern);
    List<Recipe> findAllByOrderByTitleAsc();
    // The id keeps pages apart when several recipes share a title
    Page<Recipe> findAllByOrderByTitleAscIdAsc(Pageable pageable);
    List<Recipe> findByPhotoDataIsNull();
    long countByPhotoDataIsNull();
    Optional<Recipe> findByShareToken(String shareToken);

    /** Title and origin of a recipe, without loading the photo. */
    record SourceRef(UUID id, String title, String sourceUrl) {}

    @Query("""
            SELECT new de.baier.familyadmin.recipes.RecipeRepository$SourceRef(r.id, r.title, r.sourceUrl)
            FROM Recipe r WHERE r.sourceUrl IS NOT NULL AND r.sourceUrl <> '' ORDER BY r.createdAt""")
    List<SourceRef> findAllSourceRefs();
}
