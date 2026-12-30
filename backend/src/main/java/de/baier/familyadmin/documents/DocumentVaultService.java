package de.baier.familyadmin.documents;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

/**
 * iCloud → archive: the Mac script reports what changed in iCloud "Dokumente" (moved,
 * renamed, deleted) and, now and then, every file path there. Moves are followed right
 * away; a deleted file only flags its document — the app asks the user before deleting.
 * The reverse direction (app → iCloud) is {@link DocumentRelocationService}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentVaultService {

    private static final List<DocumentRelocation.Status> OPEN =
            List.of(DocumentRelocation.Status.PENDING, DocumentRelocation.Status.FAILED);

    private final DocumentRepository documents;
    private final DocumentRelocationRepository relocations;
    private final DocumentService documentService;
    private final org.springframework.context.ApplicationEventPublisher eventPublisher;

    public record Move(String from, String to) {}

    public record EventsRequest(List<Move> moves, List<String> deleted) {}

    public record EventsResponse(int moved, int flaggedMissing, int duplicatesRemoved, int ignored) {}

    public record IndexRequest(List<String> paths) {}

    public record IndexResponse(int linked, int backInIcloud, int ambiguous) {}

    @Transactional
    public EventsResponse events(UUID ownerId, EventsRequest req) {
        List<DocumentKey> keys = documents.findKeysByOwner(ownerId);
        Map<String, DocumentKey> byVault = new HashMap<>();
        Map<String, List<DocumentKey>> byMeta = new HashMap<>();
        for (DocumentKey k : keys) {
            if (k.vaultPath() != null) byVault.put(DocumentKey.nfc(k.vaultPath()), k);
            byMeta.computeIfAbsent(k.metaKey(), x -> new ArrayList<>()).add(k);
        }
        int moved = 0, missing = 0, dupes = 0, ignored = 0;

        for (Move m : Optional.ofNullable(req.moves()).orElse(List.of())) {
            String from = clean(m.from()), to = clean(m.to());
            if (from == null || to == null) { ignored++; continue; }
            DocumentKey k = find(from, byVault, byMeta);
            if (k == null) { ignored++; continue; }
            Document doc = documents.findById(k.id()).orElse(null);
            if (doc == null) { ignored++; continue; }
            ScanArchiveService.VaultPath vp = ScanArchiveService.parse(to);
            dupes += removeUploadedTwice(doc, byMeta.getOrDefault(DocumentKey.metaKey(vp), List.of()));
            doc.setFilename(vp.filename());
            doc.setCategory(vp.category());
            doc.setSubcategory(vp.subcategory());
            doc.setYear(vp.year());
            doc.setVaultPath(to);
            doc.setIcloudMissingAt(null);
            relocations.findFirstByDocumentIdAndStatusIn(doc.getId(), OPEN).ifPresent(r -> r.setFromPath(to));
            byVault.remove(from);
            moved++;
            log.info("iCloud move followed: {} → {}", from, to);
            eventPublisher.publishEvent(new DocumentMovedEvent(doc.getId()));
        }

        for (String path : Optional.ofNullable(req.deleted()).orElse(List.<String>of())) {
            String p = clean(path);
            DocumentKey k = p == null ? null : find(p, byVault, byMeta);
            if (k == null) { ignored++; continue; }
            Document doc = documents.findById(k.id()).orElse(null);
            if (doc == null || doc.getIcloudMissingAt() != null) continue;
            doc.setIcloudMissingAt(Instant.now());
            if (doc.getVaultPath() == null) doc.setVaultPath(p);
            missing++;
            log.info("File gone from iCloud, document {} flagged: {}", doc.getId(), p);
        }
        return new EventsResponse(moved, missing, dupes, ignored);
    }

    /**
     * Every file path below "Dokumente": documents without a known path get it when exactly
     * one file fits their name and folder metadata; flagged documents whose file is back
     * lose the flag.
     */
    @Transactional
    public IndexResponse index(UUID ownerId, IndexRequest req) {
        List<String> paths = Optional.ofNullable(req.paths()).orElse(List.of()).stream()
                .map(DocumentVaultService::clean).filter(Objects::nonNull).toList();
        Set<String> present = new HashSet<>(paths);
        Map<String, List<String>> pathsByMeta = paths.stream()
                .collect(Collectors.groupingBy(p -> DocumentKey.metaKey(ScanArchiveService.parse(p))));
        List<DocumentKey> keys = documents.findKeysByOwner(ownerId);
        Map<String, Long> docsPerMeta = keys.stream().collect(Collectors.groupingBy(DocumentKey::metaKey, Collectors.counting()));
        Set<String> taken = keys.stream().map(DocumentKey::vaultPath).filter(Objects::nonNull).map(DocumentKey::nfc)
                .collect(Collectors.toSet());

        int linked = 0, ambiguous = 0;
        for (DocumentKey k : keys) {
            if (k.vaultPath() != null) continue;
            List<String> cands = pathsByMeta.getOrDefault(k.metaKey(), List.of()).stream()
                    .filter(p -> !taken.contains(p)).toList();
            if (cands.isEmpty()) continue;
            if (cands.size() > 1 || docsPerMeta.get(k.metaKey()) > 1) { ambiguous++; continue; }
            documents.findById(k.id()).ifPresent(d -> d.setVaultPath(cands.get(0)));
            taken.add(cands.get(0));
            linked++;
        }
        int back = 0;
        for (Document d : documents.findIcloudMissing(ownerId)) {
            if (d.getVaultPath() != null && present.contains(DocumentKey.nfc(d.getVaultPath()))) {
                d.setIcloudMissingAt(null);
                back++;
            }
        }
        log.info("iCloud index: {} paths, {} documents linked, {} back, {} ambiguous", paths.size(), linked, back, ambiguous);
        return new IndexResponse(linked, back, ambiguous);
    }

    @Transactional(readOnly = true)
    public List<DocumentResponse> missing(UUID ownerId) {
        return documents.findIcloudMissing(ownerId).stream().map(DocumentResponse::fromGlobal).toList();
    }

    /** Keep the document although its file is gone from iCloud: no longer tied to a path. */
    @Transactional
    public void keep(UUID ownerId, UUID id) {
        Document doc = documents.findById(id)
                .filter(d -> d.getUploadedBy().getId().equals(ownerId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        doc.setIcloudMissingAt(null);
        doc.setVaultPath(null);
    }

    private static DocumentKey find(String path, Map<String, DocumentKey> byVault, Map<String, List<DocumentKey>> byMeta) {
        DocumentKey k = byVault.get(path);
        if (k != null) return k;
        List<DocumentKey> cands = byMeta.getOrDefault(DocumentKey.metaKey(ScanArchiveService.parse(path)), List.of())
                .stream().filter(c -> c.vaultPath() == null).toList();
        return cands.size() == 1 ? cands.get(0) : null;
    }

    /**
     * sync.py may already have uploaded the file under its new path before the move was
     * reported: that copy is a duplicate of {@code doc} and is removed (only if identical).
     */
    private int removeUploadedTwice(Document doc, List<DocumentKey> atTarget) {
        int removed = 0;
        for (DocumentKey k : atTarget) {
            if (k.id().equals(doc.getId())) continue;
            Document other = documents.findById(k.id()).orElse(null);
            if (other != null && other.getFileSize() == doc.getFileSize() && Arrays.equals(other.getData(), doc.getData())) {
                documentService.delete(other);
                removed++;
                log.info("Removed duplicate {} of moved document {}", other.getId(), doc.getId());
            }
        }
        return removed;
    }

    private static String clean(String path) {
        if (!StringUtils.hasText(path)) return null;
        String folder = ScanFilingSuggestionService.cleanFolder(DocumentKey.nfc(path));
        return folder != null && folder.contains("/") ? folder : null;   // at least "<Ordner>/<Datei>"
    }
}
