package de.baier.familyadmin.documents;

import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DocumentExportServiceTest {

    private final DocumentRepository repo = mock(DocumentRepository.class);
    private final DocumentExportService service = new DocumentExportService(repo, mock(ScanInboxService.class));

    private Document doc(String cat, String sub, Integer year) {
        Document d = new Document();
        d.setId(UUID.randomUUID());
        d.setCategory(cat);
        d.setSubcategory(sub);
        d.setYear(year);
        return d;
    }

    @Test
    void tripUploadGoesNextToTheTripsOtherFiles() {
        Document d = doc(null, null, null);
        when(repo.findTripSiblingVaultPath(d.getId())).thenReturn(Optional.of("Reisen/2026/4_Australien/Camper/a.pdf"));
        assertThat(service.targetFolder(d, Set.of())).isEqualTo("Reisen/2026/4_Australien/Camper");
    }

    @Test
    void folderMetadataPrefersTheExistingFolder() {
        when(repo.findTripSiblingVaultPath(any())).thenReturn(Optional.empty());
        Document d = doc("Reisen", "4_Australien", 2026);
        assertThat(service.targetFolder(d, Set.of("Reisen/2026/4_Australien"))).isEqualTo("Reisen/2026/4_Australien");
        Document f = doc("Finanzen", "Versicherung/R&V", 2025);
        assertThat(service.targetFolder(f, Set.of("Finanzen/Versicherung/R&V/2025"))).isEqualTo("Finanzen/Versicherung/R&V/2025");
    }

    @Test
    void withoutFolderItGoesToTheScanInbox() {
        when(repo.findTripSiblingVaultPath(any())).thenReturn(Optional.empty());
        assertThat(service.targetFolder(doc(null, null, null), Set.of())).isEqualTo("_Wohin?");
    }

    @Test
    void candidatesRoundTripThroughThePathRules() {
        assertThat(DocumentExportService.folderCandidates("Gesundheit", null, 2024)).containsExactly("Gesundheit/2024");
        assertThat(DocumentExportService.folderCandidates("Job", "Petra/Bewerbung", null)).containsExactly("Job/Petra/Bewerbung");
    }
}
