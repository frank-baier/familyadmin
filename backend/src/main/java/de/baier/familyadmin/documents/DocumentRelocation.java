package de.baier.familyadmin.documents;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.util.UUID;

/**
 * A move/rename of an archive document that the Mac script (inbox.py) still has to carry
 * out in iCloud. The document's folder metadata changes only once the move is reported done.
 */
@Entity
@Table(name = "document_relocations")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentRelocation {

    public enum Status { PENDING, FAILED, DONE }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "document_id", nullable = false)
    private UUID documentId;

    @Column(name = "owner_id", nullable = false)
    private UUID ownerId;

    /** Known path below "Dokumente" at request time; null → the Mac looks the file up. */
    @Column(name = "from_path", length = 1536)
    private String fromPath;

    @Column(name = "target_folder", nullable = false, length = 1024)
    private String targetFolder;

    @Column(name = "target_filename", nullable = false, length = 255)
    private String targetFilename;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private Status status = Status.PENDING;

    @Column(name = "final_path", length = 1536)
    private String finalPath;

    @Column(columnDefinition = "TEXT")
    private String error;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();
}
