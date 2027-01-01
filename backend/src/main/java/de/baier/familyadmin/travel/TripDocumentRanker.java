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
        String filename = jdbcTemplate.queryForObject("SELECT filename FROM documents WHERE id = ?", String.class, documentId);
        String byName = filenameRole(filename);
        if (byName != null) role = byName;
        String ref = key(a.bookingReference(), 100);
        String flight = a.flight() != null ? key(a.flight().flightNumber(), 20) : null;
        String hotel = a.accommodation() != null ? key(a.accommodation().hotelName(), 200) : null;
        jdbcTemplate.update("""
                UPDATE trip_documents SET doc_role = coalesce(?, doc_role), booking_ref = coalesce(?, booking_ref),
                       flight_number = coalesce(?, flight_number), hotel = coalesce(?, hotel)
                WHERE trip_id = ? AND document_id = ?""", role, ref, flight, hotel, tripId, documentId);
    }

    /** The analysis gave nothing: keep what the file name says, else "info", so it is not analysed again. */
    public void markUnreadable(UUID tripId, UUID documentId) {
        String filename = jdbcTemplate.queryForObject("SELECT filename FROM documents WHERE id = ?", String.class, documentId);
        String role = Optional.ofNullable(filenameRole(filename)).orElse("info");
        jdbcTemplate.update("UPDATE trip_documents SET doc_role = coalesce(doc_role, ?) WHERE trip_id = ? AND document_id = ?",
                role, tripId, documentId);
    }

    public boolean isClassified(UUID tripId, UUID documentId) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT doc_role IS NOT NULL FROM trip_documents WHERE trip_id = ? AND document_id = ?",
                Boolean.class, tripId, documentId));
    }

    /** True when a cancellation belongs to the same booking as the flight. */
    public boolean flightCancelled(UUID tripId, String flightNumber) {
        String fn = key(flightNumber, 20);
        if (fn == null) return false;
        return cancelledFlights(groups(rows(tripId))).contains(fn);
    }

    private List<Row> rows(UUID tripId) {
        return jdbcTemplate.query("""
                SELECT td.document_id, d.filename, d.content_type, d.created_at,
                       td.booking_ref, td.doc_role, td.flight_number, td.hotel, td.is_primary
                FROM trip_documents td JOIN documents d ON d.id = td.document_id
                WHERE td.trip_id = ?""",
                (rs, i) -> new Row(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        rs.getTimestamp(4).toInstant(), rs.getString(5), rs.getString(6),
                        rs.getString(7), rs.getString(8), rs.getBoolean(9)), tripId);
    }

    /**
     * Recomputes which document of each booking is shown, fixes roles the file name makes clear
     * and removes flights whose booking has a cancellation.
     */
    public void recompute(UUID tripId) {
        List<Row> rows = rows(tripId);
        List<List<Row>> groups = groups(rows);
        Set<UUID> primaries = primariesOf(groups);
        int changed = 0;
        for (Row r : rows) {
            boolean primary = primaries.contains(r.documentId());
            String role = effectiveRole(r);
            if (primary != r.primary() || !Objects.equals(role, r.role())) {
                jdbcTemplate.update("""
                        UPDATE trip_documents SET is_primary = ?, doc_role = coalesce(?, doc_role)
                        WHERE trip_id = ? AND document_id = ?""", primary, role, tripId, r.documentId());
                changed++;
            }
        }
        for (String flight : cancelledFlights(groups)) {
            int removed = jdbcTemplate.update(
                    "DELETE FROM transport_legs WHERE trip_id = ? AND upper(replace(flight_number, ' ', '')) = ?",
                    tripId, flight);
            if (removed > 0) log.info("Trip {}: flight {} removed, its booking was cancelled", tripId, flight);
        }
        if (changed > 0) {
            log.info("Trip {}: {} documents in {} bookings, {} change(s)", tripId, rows.size(), groups.size(), changed);
        }
    }

    static Set<UUID> choosePrimaries(List<Row> rows) {
        return primariesOf(groups(rows));
    }

    private static Set<UUID> primariesOf(List<List<Row>> groups) {
        Set<UUID> primaries = new HashSet<>();
        for (List<Row> group : groups) primaries.add(group.stream().min(RANK).orElseThrow().documentId());
        return primaries;
    }

    /** Flight numbers of bookings that contain a cancellation. */
    static Set<String> cancelledFlights(List<List<Row>> groups) {
        Set<String> out = new HashSet<>();
        for (List<Row> g : groups) {
            if (g.stream().anyMatch(r -> "cancellation".equals(effectiveRole(r)))) {
                g.stream().map(Row::flightNumber).filter(Objects::nonNull).forEach(out::add);
            }
        }
        return out;
    }

    /**
     * Documents sharing a booking number, flight number, hotel or the booking named in the file
     * name ("Trip.com_… Flug Zürich-Kairo_…") belong to one booking.
     */
    static List<List<Row>> groups(List<Row> rows) {
        int n = rows.size();
        int[] parent = new int[n];
        for (int i = 0; i < n; i++) parent[i] = i;
        Map<String, Integer> firstByKey = new HashMap<>();
        for (int i = 0; i < n; i++) {
            Row r = rows.get(i);
            String byName = filenameBooking(r.filename());
            for (String k : Arrays.asList(
                    r.bookingRef() != null ? "ref:" + r.bookingRef() : null,
                    r.flightNumber() != null ? "flight:" + r.flightNumber() : null,
                    r.hotel() != null ? "hotel:" + r.hotel() : null,
                    byName != null ? "name:" + byName : null)) {
                if (k == null) continue;
                Integer j = firstByKey.putIfAbsent(k, i);
                if (j != null) parent[find(parent, i)] = find(parent, j);
            }
        }
        Map<Integer, List<Row>> groups = new LinkedHashMap<>();
        for (int i = 0; i < n; i++) groups.computeIfAbsent(find(parent, i), x -> new ArrayList<>()).add(rows.get(i));
        return new ArrayList<>(groups.values());
    }

    private static final java.util.regex.Pattern BOOKING_IN_NAME = java.util.regex.Pattern.compile(
            "(?i)\\b(Flug|Hotel|Mietwagen|Camper|Zug|Fähre|Bus|Transfer|Unterkunft|Apartment|Ferienwohnung)\\s+([^_\\s]+)");

    /** "Re_Trip.com_Zahlungsbestätigung Flug Zürich-Kairo_EgyptAir_12.2026.txt" → "TRIPCOM|FLUG|ZURICHKAIRO". */
    static String filenameBooking(String filename) {
        if (filename == null) return null;
        String f = filename.replaceFirst("(?i)^((re|aw|fw|fwd|wg)_)+", "");
        int us = f.indexOf('_');
        if (us <= 0) return null;
        java.util.regex.Matcher m = BOOKING_IN_NAME.matcher(f.substring(us + 1));
        if (!m.find()) return null;
        return key(f.substring(0, us), 50) + "|" + key(m.group(1), 20) + "|" + key(m.group(2), 50);
    }

    /** The document kind the file name states (the filing uses fixed words), or null. */
    static String filenameRole(String filename) {
        if (filename == null) return null;
        String f = filename.toLowerCase(Locale.ROOT);
        if (f.contains("storno") || f.contains("stornierung") || f.contains("cancellation")) return "cancellation";
        if (f.contains("reiseroute") || f.contains("ticket") || f.contains("bordkarte") || f.contains("boarding")
                || f.contains("voucher")) return "ticket";
        if (f.contains("zahlung") || f.contains("rechnung") || f.contains("quittung") || f.contains("beleg")
                || f.contains("receipt") || f.contains("invoice")) return "invoice";
        if (f.contains("buchungsbestätigung") || f.contains("reservierung") || f.contains("bestätigung")
                || f.contains("confirmation")) return "confirmation";
        if (f.contains("nachricht") || f.contains("information") || f.contains("änderung")) return "info";
        return null;
    }

    private static String effectiveRole(Row r) {
        String byName = filenameRole(r.filename());
        return byName != null ? byName : r.role();
    }

    private static final Comparator<Row> RANK = Comparator
            .comparingInt((Row r) -> effectiveRole(r) == null ? ROLE_ORDER.size() : ROLE_ORDER.indexOf(effectiveRole(r)))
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
