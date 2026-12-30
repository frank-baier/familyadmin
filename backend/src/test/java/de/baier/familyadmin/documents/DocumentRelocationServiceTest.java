package de.baier.familyadmin.documents;

import de.baier.familyadmin.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DocumentRelocationServiceTest {

    private final DocumentRelocationRepository relocations = mock(DocumentRelocationRepository.class);
    private final DocumentRepository documents = mock(DocumentRepository.class);
    private final org.springframework.context.ApplicationEventPublisher events =
            mock(org.springframework.context.ApplicationEventPublisher.class);
    private final DocumentRelocationService service = new DocumentRelocationService(relocations, documents, events);

    private final UUID ownerId = UUID.randomUUID();
    private Document doc;

    @BeforeEach
    void setUp() {
        User owner = new User();
        owner.setId(ownerId);
        doc = Document.builder().id(UUID.randomUUID()).filename("Re_RuV_12.2025.pdf").contentType("application/pdf")
                .data(new byte[]{1, 2, 3}).fileSize(3).uploadedBy(owner)
                .category("Behörden").subcategory("Finanzamt/Steuerunterlagen 2026/10 Versicherungen")
                .vaultPath("Behörden/Finanzamt/Steuerunterlagen 2026/10 Versicherungen/Re_RuV_12.2025.pdf")
                .build();
        when(documents.findById(doc.getId())).thenReturn(Optional.of(doc));
        when(relocations.save(any())).thenAnswer(i -> i.getArgument(0));
        when(relocations.findFirstByDocumentIdAndStatusIn(any(), any())).thenReturn(Optional.empty());
    }

    @Test
    void requestKeepsMetadataUntilTheMacReportsTheMove() {
        var r = service.request(ownerId, doc.getId(), new DocumentRelocationService.RelocateRequest(
                "Dokumente/Behörden/Finanzamt/Steuerunterlagen 2025/10 Versicherungen", "Re_RuV_Audi_12.2025"));

        assertThat(r.status()).isEqualTo("PENDING");
        assertThat(r.targetFolder()).isEqualTo("Behörden/Finanzamt/Steuerunterlagen 2025/10 Versicherungen");
        assertThat(r.targetFilename()).isEqualTo("Re_RuV_Audi_12.2025.pdf");   // extension kept
        assertThat(doc.getSubcategory()).isEqualTo("Finanzamt/Steuerunterlagen 2026/10 Versicherungen");
    }

    @Test
    void doneMovesTheDocumentInTheArchive() {
        DocumentRelocation job = DocumentRelocation.builder().id(UUID.randomUUID()).documentId(doc.getId())
                .ownerId(ownerId).targetFolder("x").targetFilename("y").build();
        when(relocations.findById(job.getId())).thenReturn(Optional.of(job));

        service.done(ownerId, job.getId(), "Behörden/Finanzamt/Steuerunterlagen 2025/10 Versicherungen/Re_RuV_Audi_12.2025.pdf");

        assertThat(doc.getFilename()).isEqualTo("Re_RuV_Audi_12.2025.pdf");
        assertThat(doc.getCategory()).isEqualTo("Behörden");
        assertThat(doc.getSubcategory()).isEqualTo("Finanzamt/Steuerunterlagen 2025/10 Versicherungen");
        assertThat(doc.getYear()).isNull();
        assertThat(doc.getVaultPath()).endsWith("Steuerunterlagen 2025/10 Versicherungen/Re_RuV_Audi_12.2025.pdf");
        assertThat(job.getStatus()).isEqualTo(DocumentRelocation.Status.DONE);
        verify(events).publishEvent(new DocumentMovedEvent(doc.getId()));
    }

    @Test
    void rejectsForeignDocumentsAndTheScanInbox() {
        assertThatThrownBy(() -> service.request(UUID.randomUUID(), doc.getId(),
                new DocumentRelocationService.RelocateRequest("Auto/2025", null)))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.request(ownerId, doc.getId(),
                new DocumentRelocationService.RelocateRequest("_Wohin?", null)))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.request(ownerId, doc.getId(),
                new DocumentRelocationService.RelocateRequest("Auto/../../etc", null)))
                .isInstanceOf(ResponseStatusException.class);
        verify(relocations, never()).save(any());
    }

    @Test
    void jobsCarryTheKnownPathAndHash() {
        DocumentRelocation job = DocumentRelocation.builder().id(UUID.randomUUID()).documentId(doc.getId())
                .ownerId(ownerId).fromPath(doc.getVaultPath()).targetFolder("Auto/2025").targetFilename("a.pdf").build();
        when(relocations.findByOwnerIdAndStatusInOrderByCreatedAt(ownerId, List.of(DocumentRelocation.Status.PENDING)))
                .thenReturn(List.of(job));
        when(documents.findAllById(any())).thenReturn(List.of(doc));

        var jobs = service.jobs(ownerId);

        assertThat(jobs).singleElement().satisfies(j -> {
            assertThat(j.fromPath()).isEqualTo(doc.getVaultPath());
            assertThat(j.sha256()).isEqualTo(DocumentRelocationService.sha256(new byte[]{1, 2, 3}));
        });
    }
}
