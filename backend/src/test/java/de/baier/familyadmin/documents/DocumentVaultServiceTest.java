package de.baier.familyadmin.documents;

import de.baier.familyadmin.documents.DocumentVaultService.*;
import de.baier.familyadmin.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.text.Normalizer;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DocumentVaultServiceTest {

    private final DocumentRepository documents = mock(DocumentRepository.class);
    private final DocumentRelocationRepository relocations = mock(DocumentRelocationRepository.class);
    private final DocumentService documentService = mock(DocumentService.class);
    private final org.springframework.context.ApplicationEventPublisher events =
            mock(org.springframework.context.ApplicationEventPublisher.class);
    private final DocumentVaultService service = new DocumentVaultService(documents, relocations, documentService, events);

    private final UUID ownerId = UUID.randomUUID();
    private final Map<UUID, Document> store = new LinkedHashMap<>();

    @BeforeEach
    void setUp() {
        when(documents.findById(any())).thenAnswer(i -> Optional.ofNullable(store.get(i.<UUID>getArgument(0))));
        when(documents.findKeysByOwner(ownerId)).thenAnswer(i -> store.values().stream()
                .map(d -> new DocumentKey(d.getId(), d.getFilename(), d.getCategory(), d.getSubcategory(), d.getYear(), d.getVaultPath()))
                .toList());
        when(documents.findIcloudMissing(ownerId)).thenAnswer(i -> store.values().stream()
                .filter(d -> d.getIcloudMissingAt() != null).toList());
        when(relocations.findFirstByDocumentIdAndStatusIn(any(), any())).thenReturn(Optional.empty());
    }

    private Document doc(String path, boolean knownPath, byte[] data) {
        var vp = ScanArchiveService.parse(path);
        User owner = new User();
        owner.setId(ownerId);
        Document d = Document.builder().id(UUID.randomUUID()).filename(vp.filename()).category(vp.category())
                .subcategory(vp.subcategory()).year(vp.year()).vaultPath(knownPath ? path : null)
                .data(data).fileSize(data.length).uploadedBy(owner).contentType("application/pdf").build();
        store.put(d.getId(), d);
        return d;
    }

    @Test
    void followsAMoveByKnownPath() {
        Document d = doc("Behörden/Finanzamt/Steuerunterlagen 2026/10 Versicherungen/Re_RuV.pdf", true, new byte[]{1});

        var r = service.events(ownerId, new EventsRequest(List.of(new Move(
                "Behörden/Finanzamt/Steuerunterlagen 2026/10 Versicherungen/Re_RuV.pdf",
                "Behörden/Finanzamt/Steuerunterlagen 2025/10 Versicherungen/Re_RuV_12.2025.pdf")), List.of()));

        assertThat(r.moved()).isEqualTo(1);
        assertThat(d.getSubcategory()).isEqualTo("Finanzamt/Steuerunterlagen 2025/10 Versicherungen");
        assertThat(d.getFilename()).isEqualTo("Re_RuV_12.2025.pdf");
        assertThat(d.getVaultPath()).isEqualTo("Behörden/Finanzamt/Steuerunterlagen 2025/10 Versicherungen/Re_RuV_12.2025.pdf");
    }

    @Test
    void followsAMoveOfAnOldSyncUploadByMetadataAlsoWithDecomposedUmlauts() {
        Document d = doc("Finanzen/Versicherung/Barmer/2025/Barmer_Hörgeräte.pdf", false, new byte[]{1});
        String nfd = Normalizer.normalize("Finanzen/Versicherung/Barmer/2025/Barmer_Hörgeräte.pdf", Normalizer.Form.NFD);

        var r = service.events(ownerId, new EventsRequest(List.of(new Move(nfd,
                "Behörden/Finanzamt/Steuerunterlagen 2025/02 Aussergewöhnliche Belastungen/Barmer_Hörgeräte.pdf")), null));

        assertThat(r.moved()).isEqualTo(1);
        assertThat(d.getCategory()).isEqualTo("Behörden");
        assertThat(d.getYear()).isNull();
    }

    @Test
    void removesTheCopySyncPyUploadedBeforeTheMoveWasReported() {
        Document d = doc("Reisen/2025/Thailand/Hotel.pdf", true, new byte[]{1, 2});
        Document copy = doc("Reisen/2026/Thailand/Hotel.pdf", false, new byte[]{1, 2});

        var r = service.events(ownerId, new EventsRequest(List.of(new Move(
                "Reisen/2025/Thailand/Hotel.pdf", "Reisen/2026/Thailand/Hotel.pdf")), null));

        assertThat(r.duplicatesRemoved()).isEqualTo(1);
        verify(documentService).delete(copy);
        assertThat(d.getYear()).isEqualTo(2026);
    }

    @Test
    void aDeletedFileOnlyFlagsTheDocument() {
        Document d = doc("Auto/2025/Re_ATU.pdf", true, new byte[]{1});

        var r = service.events(ownerId, new EventsRequest(null, List.of("Auto/2025/Re_ATU.pdf", "Auto/2025/unbekannt.pdf")));

        assertThat(r.flaggedMissing()).isEqualTo(1);
        assertThat(r.ignored()).isEqualTo(1);
        assertThat(d.getIcloudMissingAt()).isNotNull();
        verify(documentService, never()).delete(any());
    }

    @Test
    void indexLinksUniqueMatchesAndClearsTheFlagWhenTheFileIsBack() {
        Document old = doc("Reisen/2025/Thailand/Flüge/Ticket.pdf", false, new byte[]{1});   // parse drops "Flüge"
        Document twin1 = doc("Gesundheit/2024/Rechnung.pdf", false, new byte[]{1});
        Document twin2 = doc("Gesundheit/2024/Rechnung.pdf", false, new byte[]{2});
        Document gone = doc("Auto/2025/Re_ATU.pdf", true, new byte[]{1});
        gone.setIcloudMissingAt(java.time.Instant.now());

        var r = service.index(ownerId, new IndexRequest(List.of(
                "Reisen/2025/Thailand/Flüge/Ticket.pdf", "Gesundheit/2024/Rechnung.pdf", "Auto/2025/Re_ATU.pdf")));

        assertThat(old.getVaultPath()).isEqualTo("Reisen/2025/Thailand/Flüge/Ticket.pdf");
        assertThat(twin1.getVaultPath()).isNull();
        assertThat(twin2.getVaultPath()).isNull();
        assertThat(gone.getIcloudMissingAt()).isNull();
        assertThat(r.linked()).isEqualTo(1);
        assertThat(r.ambiguous()).isEqualTo(2);
    }
}
