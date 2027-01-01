package de.baier.familyadmin.travel;

import de.baier.familyadmin.documents.DocumentMovedEvent;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Keeps trips in step with the trip folders (Reisen/<Jahr>/<Reiseordner>): when a document is moved
 * into a trip folder, every document of that folder ends up on the folder's trip — the trip most of
 * its documents already belong to — and its flights/hotels are added. Without any linked document
 * the moved one goes through the normal auto-linker. A date range in the folder name
 * ("01_Türkei_Ägypten_23.01-07.02.") becomes the trip's dates.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TripFolderService {

    /** "23.01-07.02.", "25.09.-28.09.", "10.08._02.09.2026" */
    private static final Pattern DATE_RANGE = Pattern.compile(
            "(\\d{1,2})\\.(\\d{1,2})\\.?\\s*[-–_]\\s*(\\d{1,2})\\.(\\d{1,2})\\.?(\\d{4})?");

    private final TripAutoLinkerService autoLinker;
    private final TripRepository tripRepository;
    private final JdbcTemplate jdbcTemplate;
    private final TripDocumentRanker ranker;

    private record FolderDoc(UUID id, UUID tripId) {}

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onDocumentMoved(DocumentMovedEvent event) {
        try {
            reconcileFolderOf(event.documentId());
        } catch (Exception e) {
            log.error("Trip update after moving document {} failed: {}", event.documentId(), e.getMessage(), e);
        }
    }

    /**
     * Catches up what a move could not do yet: documents whose text was indexed only later, and
     * documents on the trip without a booking/role. Only folders of current and coming trips.
     */
    @Scheduled(initialDelay = 120_000, fixedDelay = 900_000)
    public void catchUp() {
        List<UUID> oneDocPerFolder = jdbcTemplate.queryForList("""
                SELECT DISTINCT ON (d.subcategory, d.year) d.id FROM documents d
                WHERE d.category = 'Reisen' AND d.subcategory IS NOT NULL
                  AND EXISTS (SELECT 1 FROM document_chunks c WHERE c.document_id = d.id AND c.chunk_index >= 0)
                  AND NOT EXISTS (SELECT 1 FROM trip_documents td WHERE td.document_id = d.id AND td.doc_role IS NOT NULL)
                  AND EXISTS (SELECT 1 FROM documents s
                              JOIN trip_documents t2 ON t2.document_id = s.id
                              JOIN trips t ON t.id = t2.trip_id
                              WHERE s.category = d.category AND s.subcategory = d.subcategory
                                AND s.year IS NOT DISTINCT FROM d.year AND t.end_date >= current_date - 60)
                ORDER BY d.subcategory, d.year, d.created_at""", UUID.class);
        for (UUID id : oneDocPerFolder) {
            try {
                reconcileFolderOf(id);
            } catch (Exception e) {
                log.warn("Trip folder catch-up for document {} failed: {}", id, e.getMessage());
            }
        }
    }

    /** One folder at a time: moves arrive in bursts and must not link or analyse twice. */
    public synchronized void reconcileFolderOf(UUID documentId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT category, subcategory, year, uploaded_by FROM documents WHERE id = ?", documentId);
        if (rows.isEmpty()) return;
        Map<String, Object> doc = rows.get(0);
        String category = (String) doc.get("category");
        String folder = (String) doc.get("subcategory");
        Integer year = (Integer) doc.get("year");
        if (!"Reisen".equalsIgnoreCase(category) || !StringUtils.hasText(folder)) {
            return; // not a trip folder (e.g. loose in Reisen/2027): links stay as they are
        }

        Optional<UUID> folderTrip = autoLinker.folderTrip(category, folder, year, null);
        if (folderTrip.isEmpty()) {
            // New folder without any trip yet: the moved document decides (auto-linker, may create the trip)
            String text = text(documentId);
            UUID uploader = (UUID) doc.get("uploaded_by");
            autoLinker.autoLink(documentId, autoLinker.analyzeDocument(text, folder), folder, year, uploader);
            folderTrip = autoLinker.folderTrip(category, folder, year, null);
            if (folderTrip.isEmpty()) return;
        }

        Trip trip = tripRepository.findById(folderTrip.get()).orElseThrow();
        List<FolderDoc> docs = jdbcTemplate.query("""
                SELECT d.id, td.trip_id FROM documents d
                LEFT JOIN trip_documents td ON td.document_id = d.id
                WHERE d.category = ? AND d.subcategory = ? AND d.year IS NOT DISTINCT FROM ?""",
                (rs, i) -> new FolderDoc(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class)),
                category, folder, year);
        // Analyse first (LLM, no transaction), then apply cancellations before bookings so a
        // cancelled flight is not added back by its older booking confirmation.
        record Work(UUID documentId, boolean onTrip, Optional<TravelDocumentAnalysis> analysis) {}
        List<Work> work = new ArrayList<>();
        for (FolderDoc d : docs) {
            boolean onTrip = trip.getId().equals(d.tripId());
            if (onTrip && ranker.isClassified(trip.getId(), d.id())) continue;
            String text = text(d.id());
            if (text.isBlank()) continue; // not indexed yet: the catch-up comes back for it
            work.add(new Work(d.id(), onTrip, autoLinker.analyzeDocument(text, folder)));
        }
        work.sort(Comparator.comparing(w -> !w.analysis().map(a -> "cancellation".equals(a.documentType())).orElse(false)));
        int added = 0;
        for (Work w : work) {
            if (w.onTrip()) {
                autoLinker.classifyOnTrip(trip.getId(), w.documentId(), w.analysis());
            } else {
                autoLinker.applyToTrip(trip, w.documentId(), w.analysis());
                added++;
            }
        }
        boolean datesChanged = applyFolderDates(trip, folder, year);
        if (added > 0 || datesChanged) {
            log.info("Trip '{}' follows folder '{}/{}': {} document(s) added{}", trip.getTitle(), year, folder,
                    added, datesChanged ? ", dates from the folder name" : "");
        }
    }

    /** Dates written in the folder name win: the user named the folder. */
    private boolean applyFolderDates(Trip trip, String folder, Integer year) {
        Optional<LocalDate[]> range = folderDates(folder, year != null ? year : trip.getStartDate().getYear());
        if (range.isEmpty()) return false;
        LocalDate start = range.get()[0], end = range.get()[1];
        if (start.equals(trip.getStartDate()) && end.equals(trip.getEndDate())) return false;
        jdbcTemplate.update("UPDATE trips SET start_date = ?, end_date = ?, updated_at = now() WHERE id = ?",
                start, end, trip.getId());
        return true;
    }

    /** Start and end from a folder name like "01_Türkei_Ägypten_23.01-07.02." in the folder of {@code year}. */
    static Optional<LocalDate[]> folderDates(String folder, int year) {
        Matcher m = DATE_RANGE.matcher(folder);
        if (!m.find()) return Optional.empty();
        try {
            int y = m.group(5) != null ? Integer.parseInt(m.group(5)) : year;
            LocalDate end = LocalDate.of(y, Integer.parseInt(m.group(4)), Integer.parseInt(m.group(3)));
            LocalDate start = LocalDate.of(y, Integer.parseInt(m.group(2)), Integer.parseInt(m.group(1)));
            if (start.isAfter(end)) start = start.minusYears(1); // 28.12.–05.01. in the folder of the new year
            return Optional.of(new LocalDate[]{start, end});
        } catch (java.time.DateTimeException e) {
            return Optional.empty();
        }
    }

    /** The document's extracted text (its chunks without the AI summary). */
    private String text(UUID documentId) {
        return String.join("\n", jdbcTemplate.queryForList(
                "SELECT chunk_text FROM document_chunks WHERE document_id = ? AND chunk_index >= 0 ORDER BY chunk_index",
                String.class, documentId));
    }
}
