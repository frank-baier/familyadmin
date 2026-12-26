package de.baier.familyadmin.documents;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DocumentRepository extends JpaRepository<Document, UUID> {

    @Query("""
            SELECT d FROM Document d
            WHERE (d.uploadedBy.id = :userId
               OR d.uploadedBy IN (SELECT s.owner FROM UserDocumentShare s WHERE s.sharedWith.id = :userId))
            ORDER BY d.createdAt DESC
            """)
    Page<Document> findVisibleByUser(@Param("userId") UUID userId, Pageable pageable);

    @Query("""
            SELECT new de.baier.familyadmin.documents.DocumentTreeNode(d.category, d.year, d.subcategory, COUNT(d))
            FROM Document d
            WHERE (d.uploadedBy.id = :userId
               OR d.uploadedBy IN (SELECT s.owner FROM UserDocumentShare s WHERE s.sharedWith.id = :userId))
            GROUP BY d.category, d.year, d.subcategory
            ORDER BY d.category NULLS LAST, d.year DESC NULLS LAST, d.subcategory NULLS LAST
            """)
    List<DocumentTreeNode> findGroupedTreeForUser(@Param("userId") UUID userId);

    /** Key fields of the owner's documents, for matching iCloud paths. */
    @Query("""
            SELECT new de.baier.familyadmin.documents.DocumentKey(d.id, d.filename, d.category, d.subcategory, d.year, d.vaultPath)
            FROM Document d WHERE d.uploadedBy.id = :ownerId
            """)
    List<DocumentKey> findKeysByOwner(@Param("ownerId") UUID ownerId);

    @Query("SELECT d FROM Document d WHERE d.uploadedBy.id = :ownerId AND d.icloudMissingAt IS NOT NULL ORDER BY d.icloudMissingAt DESC")
    List<Document> findIcloudMissing(@Param("ownerId") UUID ownerId);

    @Query("SELECT d FROM Document d WHERE d.uploadedBy.id = :ownerId AND d.icloudExport = 'PENDING' ORDER BY d.createdAt")
    List<Document> findPendingIcloudExports(@Param("ownerId") UUID ownerId);

    Optional<Document> findFirstByUploadedBy_IdAndVaultPath(UUID ownerId, String vaultPath);

    /** iCloud folder of another document of the same trip(s), if one is known. */
    @Query(value = """
            SELECT d2.vault_path FROM trip_documents t1
            JOIN trip_documents t2 ON t2.trip_id = t1.trip_id AND t2.document_id <> t1.document_id
            JOIN documents d2 ON d2.id = t2.document_id
            WHERE t1.document_id = :documentId AND d2.vault_path IS NOT NULL AND left(d2.vault_path, 6) <> '_Wohin'
            ORDER BY d2.created_at DESC LIMIT 1
            """, nativeQuery = true)
    Optional<String> findTripSiblingVaultPath(@Param("documentId") UUID documentId);

    Optional<Document> findFirstByFilenameAndCategoryAndSubcategoryAndYear(
            String filename, String category, String subcategory, Integer year);

    @Query("""
            SELECT d FROM Document d
            WHERE (:category IS NULL OR d.category = :category)
              AND (:year IS NULL OR d.year = :year)
              AND (:subcategory IS NULL OR d.subcategory = :subcategory)
              AND (:subcategoryPrefix IS NULL
                   OR d.subcategory = :subcategoryPrefix
                   OR d.subcategory LIKE CONCAT(:subcategoryPrefix, '/%'))
              AND (d.uploadedBy.id = :userId
               OR d.uploadedBy IN (SELECT s.owner FROM UserDocumentShare s WHERE s.sharedWith.id = :userId))
            ORDER BY d.createdAt DESC
            """)
    Page<Document> findFiltered(
            @Param("category") String category,
            @Param("year") Integer year,
            @Param("subcategory") String subcategory,
            @Param("subcategoryPrefix") String subcategoryPrefix,
            @Param("userId") UUID userId,
            Pageable pageable);

    @Query(value = """
            SELECT * FROM documents d
            WHERE NOT EXISTS (SELECT 1 FROM document_chunks dc WHERE dc.document_id = d.id)
              AND d.indexing_skipped = false
            ORDER BY d.created_at DESC
            """,
            countQuery = """
            SELECT COUNT(*) FROM documents d
            WHERE NOT EXISTS (SELECT 1 FROM document_chunks dc WHERE dc.document_id = d.id)
              AND d.indexing_skipped = false
            """,
            nativeQuery = true)
    Page<Document> findUnindexed(Pageable pageable);

    @Modifying
    @Query(value = """
            UPDATE documents SET indexing_skipped = true
            WHERE NOT EXISTS (SELECT 1 FROM document_chunks dc WHERE dc.document_id = id)
            """, nativeQuery = true)
    int markAllUnindexedAsSkipped();

    @Query(value = """
            SELECT d.id FROM documents d
            WHERE NOT EXISTS (SELECT 1 FROM document_chunks dc WHERE dc.document_id = d.id)
              AND d.indexing_skipped = false
              AND d.content_type NOT IN ('image/jpeg', 'image/jpg', 'image/heic')
            """, nativeQuery = true)
    List<UUID> findUnindexedIds();
}
