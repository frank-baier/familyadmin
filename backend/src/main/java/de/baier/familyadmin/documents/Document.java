package de.baier.familyadmin.documents;

import de.baier.familyadmin.user.User;

import jakarta.persistence.*;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "documents")
@EntityListeners(AuditingEntityListener.class)
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Document {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private String filename;

    @Column(name = "content_type", nullable = false, length = 127)
    private String contentType;

    @Column(name = "file_size", nullable = false)
    private long fileSize;

    @Column(columnDefinition = "BYTEA", nullable = false)
    private byte[] data;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "uploaded_by", nullable = false)
    private User uploadedBy;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private DocumentSource source = DocumentSource.UPLOAD;

    @Column(name = "email_subject", length = 512)
    private String emailSubject;

    @Column(length = 255)
    private String category;

    @Column(length = 255)
    private String subcategory;

    @Column
    private Integer year;

    /** AI description from the Scan-Eingang (issuer, date, amount …), indexed as an extra chunk. */
    @Column(name = "ai_summary", columnDefinition = "TEXT")
    private String aiSummary;

    /** Path below iCloud "Dokumente" when known (Scan-Eingang, mail, moves from the app). */
    @Column(name = "vault_path", length = 1536)
    private String vaultPath;

    /** Set when the file disappeared from iCloud (reported by the Mac); the user decides. */
    @Column(name = "icloud_missing_at")
    private Instant icloudMissingAt;

    /** App upload still to be written to iCloud by the Mac: PENDING, DONE or FAILED; null = came from iCloud. */
    @Column(name = "icloud_export", length = 20)
    private String icloudExport;

    @Column(name = "icloud_export_error", columnDefinition = "TEXT")
    private String icloudExportError;

    @Column(name = "indexing_skipped", nullable = false)
    @Builder.Default
    private boolean indexingSkipped = false;

    @CreatedDate
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
