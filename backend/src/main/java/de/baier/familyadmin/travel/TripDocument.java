package de.baier.familyadmin.travel;

import de.baier.familyadmin.documents.Document;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "trip_documents")
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TripDocument {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id", nullable = false)
    private Trip trip;

    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "document_id", nullable = false)
    private Document document;

    /** Most important document of its booking (set by TripDocumentRanker); the others are "Weitere Belege". */
    @Column(name = "is_primary", nullable = false)
    @Builder.Default
    private boolean primary = true;
}
