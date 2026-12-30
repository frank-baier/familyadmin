package de.baier.familyadmin.travel;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.text.Normalizer;
import java.time.Instant;
import java.util.*;

/**
 * Keeps one document per booking visible on a trip. Documents of one booking (same booking
 * number, flight number or hotel) form a group; the most important one is primary:
 * cancellation, then ticket/itinerary, confirmation, invoice, info; German before English
 * ("…_englisch_…"), PDF before text, newest first. The others stay linked as "Weitere Belege".
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TripDocumentRanker {

    private static final List<String> ROLE_ORDER = List.of("cancellation", "ticket", "confirmation", "invoice", "info");

    private final JdbcTemplate jdbcTemplate;

    record Row(UUID documentId, String filename, String contentType, Instant createdAt,
                       String bookingRef, String role, String flightNumber, String hotel, boolean primary) {}

    /** Stores what the analysis says about the document's booking (never clears known values). */
    public void classify(UUID tripId, UUID documentId, TravelDocumentAnalysis a) {
        String role = StringUtils.hasText(a.documentRole()) ? a.documentRole().strip().toLowerCase(Locale.ROOT) : null;
        if ("cancellation".equals(a.documentType())) role = "cancellation";
        if (role != null && !ROLE_ORDER.contains(role)) role = "info";
        String ref = key(a.bookingReference(), 100);
        String flight = a.flight() != null ? key(a.flight().flightNumber(), 20) : null;
        String hotel = a.accommodation() != null ? key(a.accommodation().hotelName(), 200) : null;
        jdbcTemplate.update("""
                UPDATE trip_documents SET doc_role = coalesce(?, doc_role), booking_ref = coalesce(?, booking_ref),
                       flight_number = coalesce(?, flight_number), hotel = coalesce(?, hotel)
                WHERE trip_id = ? AND document_id = ?""", role, ref, flight, hotel, tripId, documentId);
    }

    public boolean isClassified(UUID tripId, UUID documentId) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT doc_role IS NOT NULL FROM trip_documents WHERE trip_id = ? AND document_id = ?",
                Boolean.class, tripId, documentId));
    }

    public boolean flightCancelled(UUID tripId, String flightNumber) {
        if (!StringUtils.hasText(flightNumber)) return false;
        Integer n = jdbcTemplate.queryForObject("""
                SELECT count(*) FROM trip_documents
                WHERE trip_id = ? AND doc_role = 'cancellation' AND flight_number = ?""",
                Integer.class, tripId, key(flightNumber, 20));
        return n != null && n > 0;
    }

    /** Recomputes which document of each booking is shown. */
    public void recompute(UUID tripId) {
        List<Row> rows = jdbcTemplate.query("""
                SELECT td.document_id, d.filename, d.content_type, d.created_at,
                       td.booking_ref, td.doc_role, td.flight_number, td.hotel, td.is_primary
                FROM trip_documents td JOIN documents d ON d.id = td.document_id
                WHERE td.trip_id = ?""",
                (rs, i) -> new Row(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        rs.getTimestamp(4).toInstant(), rs.getString(5), rs.getString(6),
                        rs.getString(7), rs.getString(8), rs.getBoolean(9)), tripId);

        Set<UUID> primaries = choosePrimaries(rows);
        int changed = 0;
        for (Row r : rows) {
            boolean primary = primaries.contains(r.documentId());
            if (primary != r.primary()) {
                jdbcTemplate.update("UPDATE trip_documents SET is_primary = ? WHERE trip_id = ? AND document_id = ?",
                        primary, tripId, r.documentId());
                changed++;
            }
        }
        if (changed > 0) {
            log.info("Trip {}: {} documents, {} shown, {} visibility change(s)", tripId, rows.size(), primaries.size(), changed);
        }
    }

    /** Groups the documents by booking and returns the shown one of each group. */
    static Set<UUID> choosePrimaries(List<Row> rows) {
        // Documents sharing a booking number, flight number or hotel belong to one booking
        int n = rows.size();
        int[] parent = new int[n];
        for (int i = 0; i < n; i++) parent[i] = i;
        Map<String, Integer> firstByKey = new HashMap<>();
        for (int i = 0; i < n; i++) {
            Row r = rows.get(i);
            for (String k : Arrays.asList(
                    r.bookingRef() != null ? "ref:" + r.bookingRef() : null,
                    r.flightNumber() != null ? "flight:" + r.flightNumber() : null,
                    r.hotel() != null ? "hotel:" + r.hotel() : null)) {
                if (k == null) continue;
                Integer j = firstByKey.putIfAbsent(k, i);
                if (j != null) parent[find(parent, i)] = find(parent, j);
            }
        }
        Map<Integer, List<Row>> groups = new HashMap<>();
        for (int i = 0; i < n; i++) groups.computeIfAbsent(find(parent, i), x -> new ArrayList<>()).add(rows.get(i));
        Set<UUID> primaries = new HashSet<>();
        for (List<Row> group : groups.values()) {
            primaries.add(group.stream().min(RANK).orElseThrow().documentId());
        }
        return primaries;
    }

    private static final Comparator<Row> RANK = Comparator
            .comparingInt((Row r) -> r.role() == null ? ROLE_ORDER.size() : ROLE_ORDER.indexOf(r.role()))
            .thenComparing(r -> isEnglishCopy(r.filename()))
            .thenComparing(r -> !"application/pdf".equals(r.contentType()))
            .thenComparing(Row::createdAt, Comparator.reverseOrder());

    private static boolean isEnglishCopy(String filename) {
        String f = filename.toLowerCase(Locale.ROOT);
        return f.contains("englisch") || f.contains("english");
    }

    /** Upper case, no spaces/diacritics, so "ms 774" = "MS774" and "Hôtel X" = "HOTEL X". */
    static String key(String value, int max) {
        if (!StringUtils.hasText(value) || "null".equalsIgnoreCase(value.strip())) return null;
        String k = Normalizer.normalize(value, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT).replaceAll("[\\s\\-./]+", "");
        if (k.isEmpty()) return null;
        return k.length() > max ? k.substring(0, max) : k;
    }

    private static int find(int[] parent, int i) {
        while (parent[i] != i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    }
}
