package de.baier.familyadmin.documents;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Keeps the archive and iCloud "Dokumente" in step when a document is moved or renamed in
 * the app: the request becomes a job, the Mac script moves the file (never overwrites,
 * never deletes) and reports the final path, and only then the document's folder metadata
 * follows. Only the owner's documents can be moved — the Mac works in the owner's iCloud.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentRelocationService {

    private static final List<DocumentRelocation.Status> OPEN =
            List.of(DocumentRelocation.Status.PENDING, DocumentRelocation.Status.FAILED);

    private final DocumentRelocationRepository relocations;
    private final DocumentRepository documents;
    private final ApplicationEventPublisher events;

    public record RelocateRequest(String folder, String filename) {}

    /** State of an open move, for the documents page. */
    public record RelocationResponse(UUID id, UUID documentId, String status, String targetFolder,
                                     String targetFilename, String error, Instant createdAt) {
        static RelocationResponse from(DocumentRelocation r) {
            return new RelocationResponse(r.getId(), r.getDocumentId(), r.getStatus().name(), r.getTargetFolder(),
                    r.getTargetFilename(), r.getError(), r.getCreatedAt());
        }
    }

    /** A move for the Mac script. */
    public record RelocationJob(UUID id, UUID documentId, String fromPath, String filename, String sha256,
                                long fileSize, String category, String subcategory, Integer year,
                                String folder, String targetFilename) {}

    @Transactional
    public RelocationResponse request(UUID userId, UUID documentId, RelocateRequest req) {
        Document doc = documents.findById(documentId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (!doc.getUploadedBy().getId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Nur eigene Dokumente lassen sich verschieben (sie liegen in deinem iCloud)");
        }
        String folder = ScanFilingSuggestionService.cleanFolder(req != null ? req.folder() : null);
        if (folder == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Ordner fehlt oder ist ungültig");
        String filename = ScanFilingSuggestionService.cleanFilename(
                req != null && StringUtils.hasText(req.filename()) ? req.filename() : doc.getFilename(),
                doc.getFilename());

        DocumentRelocation job = relocations.findFirstByDocumentIdAndStatusIn(documentId, OPEN)
                .orElseGet(() -> DocumentRelocation.builder().documentId(documentId).ownerId(userId).build());
        job.setFromPath(doc.getVaultPath());
        job.setTargetFolder(folder);
        job.setTargetFilename(filename);
        job.setStatus(DocumentRelocation.Status.PENDING);
        job.setError(null);
        job.setUpdatedAt(Instant.now());
        return RelocationResponse.from(relocations.save(job));
    }

    @Transactional
    public void cancel(UUID userId, UUID documentId) {
        relocations.findFirstByDocumentIdAndStatusIn(documentId, OPEN)
                .filter(r -> r.getOwnerId().equals(userId))
                .ifPresent(relocations::delete);
    }

    @Transactional(readOnly = true)
    public List<RelocationResponse> open(UUID userId) {
        return relocations.findByOwnerIdAndStatusInOrderByCreatedAt(userId, OPEN).stream()
                .map(RelocationResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public List<RelocationJob> jobs(UUID userId) {
        List<DocumentRelocation> pending = relocations.findByOwnerIdAndStatusInOrderByCreatedAt(
                userId, List.of(DocumentRelocation.Status.PENDING));
        Map<UUID, Document> docs = documents.findAllById(pending.stream().map(DocumentRelocation::getDocumentId).toList())
                .stream().collect(Collectors.toMap(Document::getId, Function.identity()));
        return pending.stream()
                .filter(r -> docs.containsKey(r.getDocumentId()))
                .map(r -> {
                    Document d = docs.get(r.getDocumentId());
                    return new RelocationJob(r.getId(), d.getId(), r.getFromPath(), d.getFilename(), sha256(d.getData()),
                            d.getFileSize(), d.getCategory(), d.getSubcategory(), d.getYear(),
                            r.getTargetFolder(), r.getTargetFilename());
                }).toList();
    }

    /** The Mac moved the file to {@code finalPath} (relative to "Dokumente"): the archive follows. */
    @Transactional
    public void done(UUID userId, UUID id, String finalPath) {
        DocumentRelocation job = ownedPending(userId, id);
        if (ScanFilingSuggestionService.cleanFolder(finalPath) == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "finalPath fehlt oder ist ungültig");
        }
        String path = finalPath.strip();
        Document doc = documents.findById(job.getDocumentId()).orElse(null);
        if (doc != null) {
            ScanArchiveService.VaultPath vp = ScanArchiveService.parse(path);
            doc.setFilename(vp.filename());
            doc.setCategory(vp.category());
            doc.setSubcategory(vp.subcategory());
            doc.setYear(vp.year());
            doc.setVaultPath(path);
            log.info("Document {} moved in iCloud → {}", doc.getId(), path);
            events.publishEvent(new DocumentMovedEvent(doc.getId()));
        }
        job.setStatus(DocumentRelocation.Status.DONE);
        job.setFinalPath(path);
        job.setError(null);
        job.setUpdatedAt(Instant.now());
    }

    @Transactional
    public void failed(UUID userId, UUID id, String error) {
        DocumentRelocation job = ownedPending(userId, id);
        job.setStatus(DocumentRelocation.Status.FAILED);
        job.setError(StringUtils.hasText(error) ? error.strip() : "unbekannter Fehler");
        job.setUpdatedAt(Instant.now());
        log.warn("Move of document {} failed: {}", job.getDocumentId(), job.getError());
    }

    private DocumentRelocation ownedPending(UUID userId, UUID id) {
        DocumentRelocation job = relocations.findById(id)
                .filter(r -> r.getOwnerId().equals(userId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (job.getStatus() != DocumentRelocation.Status.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Verschieben ist nicht mehr offen");
        }
        return job;
    }

    static String sha256(byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
