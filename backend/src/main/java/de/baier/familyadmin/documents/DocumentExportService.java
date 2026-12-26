package de.baier.familyadmin.documents;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.stream.Collectors;

/**
 * App uploads → iCloud: a document uploaded in the app (documents page, travel app) is
 * marked PENDING; the Mac script writes it as a new file into iCloud "Dokumente" and
 * reports the path. Target: the folder of the trip's other documents, else the existing
 * folder matching the document's folder metadata, else "_Wohin?" — there the Scan-Eingang
 * suggests a folder and filing it moves this same document (no second copy).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class DocumentExportService {

    public static final String PENDING = "PENDING";
    public static final String DONE = "DONE";
    public static final String FAILED = "FAILED";
    static final String INBOX = "_Wohin?";

    private final DocumentRepository documents;
    private final ScanInboxService scanInbox;

    public record ExportJob(UUID id, String folder, String filename, String sha256, long fileSize, String fileUrl) {}

    /** Marks an app upload for iCloud (no-op for a document that already has a file there). */
    @Transactional
    public void requestExport(UUID documentId) {
        documents.findById(documentId).ifPresent(d -> {
            if (d.getVaultPath() == null && d.getIcloudExport() == null) d.setIcloudExport(PENDING);
        });
    }

    @Transactional(readOnly = true)
    public List<ExportJob> jobs(UUID ownerId) {
        List<Document> pending = documents.findPendingIcloudExports(ownerId);
        if (pending.isEmpty()) return List.of();
        Set<String> folders = scanInbox.catalog(ownerId).stream()
                .map(f -> DocumentKey.nfc(f.path())).collect(Collectors.toSet());
        return pending.stream().map(d -> new ExportJob(d.getId(), targetFolder(d, folders), d.getFilename(),
                DocumentRelocationService.sha256(d.getData()), d.getFileSize(),
                "/api/documents/" + d.getId() + "/download")).toList();
    }

    String targetFolder(Document d, Set<String> catalogFolders) {
        Optional<String> sibling = documents.findTripSiblingVaultPath(d.getId());
        if (sibling.isPresent()) {
            String p = sibling.get();
            int i = p.lastIndexOf('/');
            if (i > 0) return p.substring(0, i);
        }
        if (StringUtils.hasText(d.getCategory())) {
            List<String> candidates = folderCandidates(d.getCategory(), d.getSubcategory(), d.getYear());
            for (String c : candidates) if (catalogFolders.contains(DocumentKey.nfc(c))) return c;
            if (!candidates.isEmpty()) return candidates.get(0);
        }
        return INBOX;
    }

    /** Folders whose path gives back exactly this metadata (sync.py rules), likeliest first. */
    static List<String> folderCandidates(String category, String subcategory, Integer year) {
        List<String> out = new ArrayList<>();
        String sub = StringUtils.hasText(subcategory) ? subcategory : null;
        String y = year != null ? year.toString() : null;
        if (sub != null && y != null) {
            if (sub.contains("/")) { out.add(category + "/" + sub + "/" + y); out.add(category + "/" + y + "/" + sub); }
            else { out.add(category + "/" + y + "/" + sub); out.add(category + "/" + sub + "/" + y); }
        } else if (sub != null) {
            out.add(category + "/" + sub);
        } else if (y != null) {
            out.add(category + "/" + y);
        } else {
            out.add(category);
        }
        return out.stream().filter(f -> {
            var vp = ScanArchiveService.parse(f + "/x");
            return Objects.equals(vp.category(), category) && Objects.equals(vp.subcategory(), sub)
                    && Objects.equals(vp.year(), year);
        }).toList();
    }

    /** The Mac wrote the file to {@code finalPath} (relative to "Dokumente"). */
    @Transactional
    public void done(UUID ownerId, UUID id, String finalPath) {
        Document doc = owned(ownerId, id);
        if (!StringUtils.hasText(finalPath) || finalPath.contains("..")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "finalPath fehlt oder ist ungültig");
        }
        String path = DocumentKey.nfc(finalPath.strip());
        doc.setVaultPath(path);
        doc.setIcloudExport(DONE);
        doc.setIcloudExportError(null);
        if (!path.startsWith(INBOX + "/")) {
            // the name may have got " 2"; keep the archive in step with the file
            ScanArchiveService.VaultPath vp = ScanArchiveService.parse(path);
            doc.setFilename(vp.filename());
            doc.setCategory(vp.category());
            doc.setSubcategory(vp.subcategory());
            doc.setYear(vp.year());
        }
        log.info("App upload {} written to iCloud: {}", id, path);
    }

    @Transactional
    public void failed(UUID ownerId, UUID id, String error) {
        Document doc = owned(ownerId, id);
        doc.setIcloudExport(FAILED);
        doc.setIcloudExportError(StringUtils.hasText(error) ? error.strip() : "unbekannter Fehler");
        log.warn("Writing app upload {} to iCloud failed: {}", id, doc.getIcloudExportError());
    }

    private Document owned(UUID ownerId, UUID id) {
        return documents.findById(id)
                .filter(d -> d.getUploadedBy().getId().equals(ownerId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }
}
