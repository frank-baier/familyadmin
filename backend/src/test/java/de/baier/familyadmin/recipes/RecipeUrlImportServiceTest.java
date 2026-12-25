package de.baier.familyadmin.recipes;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static de.baier.familyadmin.recipes.RecipeUrlImportService.normalizeUrl;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class RecipeUrlImportServiceTest {

    @Test
    void samePageIsRecognisedDespiteDifferentSpelling() {
        String expected = normalizeUrl("https://www.einfachkochen.de/rezepte/thunfischtatar");
        assertThat(normalizeUrl(" http://EinfachKochen.de/rezepte/thunfischtatar/?utm_source=x&fbclid=1#schritt-2 "))
                .isEqualTo(expected);
        assertThat(normalizeUrl("https://www.einfachkochen.de/rezepte/lachstatar")).isNotEqualTo(expected);
        // Real parameters identify the page
        assertThat(normalizeUrl("https://a.de/r?id=1")).isNotEqualTo(normalizeUrl("https://a.de/r?id=2"));
    }

    @Test
    void existingRecipeIsReportedInsteadOfImportedAgain() {
        UUID id = UUID.randomUUID();
        RecipeRepository repo = mock(RecipeRepository.class);
        when(repo.findAllSourceRefs()).thenReturn(List.of(
                new RecipeRepository.SourceRef(id, "Thunfischtatar", "https://www.example.invalid/tatar")));

        var result = new RecipeUrlImportService(repo, new ObjectMapper())
                .importFromUrl("https://example.invalid/tatar/", null);

        assertThat(result.status()).isEqualTo("duplicate");
        assertThat(result.id()).isEqualTo(id);
        verify(repo, never()).save(any());
    }
}
