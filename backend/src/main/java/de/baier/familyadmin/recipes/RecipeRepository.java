package de.baier.familyadmin.recipes;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RecipeRepository extends JpaRepository<Recipe, UUID> {
    List<Recipe> findByTitleContainingIgnoreCase(String title);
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
