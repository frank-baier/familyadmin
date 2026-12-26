package de.baier.familyadmin.travel;

import de.baier.familyadmin.ai.AnthropicChatService;
import de.baier.familyadmin.exception.ResourceNotFoundException;

import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;


/**
 * Suggests merging trips that share their period (overlapping or back to back, whatever the
 * country — weighted highest) or go to the same country and start within four weeks of each other
 * (e.g. family members flying to Kairo on different days, some via Istanbul, back from Hurghada).
 * Merges them on request; nothing is merged automatically.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class TripMergeService {

    /** Trips belong together when they start at most this many days after the earliest one. */
    static final int WINDOW_DAYS = 28;
    /** Older trips are not suggested any more. */
    private static final int LOOKBACK_DAYS = 90;
    /** Trips whose periods are at most this many days apart count as one journey. */
    static final int GAP_DAYS = 3;
    static final String UNKNOWN_COUNTRY = "unbekannt";

    private static final ZoneId ZURICH = ZoneId.of("Europe/Zurich");
    private static final DateTimeFormatter MONTH_YEAR = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.GERMAN);

    private static final String COUNTRY_SYSTEM = """
            Du bestimmst das Zielland einer Reise. Die Familie wohnt in Deutschland nahe Basel und \
            fliegt meist ab Basel (BSL, EuroAirport Basel-Mulhouse), Zürich (ZRH) oder Mulhouse ab. \
            Das Zielland ist das Land, in dem die Reisenden Urlaub machen – nie der Heimatflughafen. \
            Bei einem Rückflug (z. B. Hurghada → Basel) ist es das Land des Abflugorts. \
            Achtung: Abflug- und Zielort der Flüge können vertauscht sein; die Dateinamen sind meist zuverlässiger. \
            Antworte NUR mit dem deutschen Ländernamen (z. B. Ägypten, Türkei, Australien), ohne Satzzeichen. \
            Ist es nicht erkennbar, antworte: unbekannt""";

    public record SuggestedTrip(UUID id, String title, String destination,
                                LocalDate startDate, LocalDate endDate, int documentCount) {}

    public record MergeSuggestion(String country, String proposedTitle,
                                  LocalDate startDate, LocalDate endDate,
                                  UUID targetTripId, List<SuggestedTrip> trips) {}

    /** What we know about a trip from its legs and documents; start/end are null when unreliable. */
    private record TripFacts(Trip trip, LocalDate start, LocalDate end, int documentCount,
                             List<String> legs, List<String> filenames) {}

    private final TripRepository tripRepository;
    private final AnthropicChatService anthropicChatService;
    private final JdbcTemplate jdbcTemplate;
    private final EntityManager entityManager;

    // ── Suggestions ───────────────────────────────────────────────────────────

    public List<MergeSuggestion> getSuggestions() {
        LocalDate cutoff = LocalDate.now(ZURICH).minusDays(LOOKBACK_DAYS);
        List<TripFacts> facts = tripRepository.findAllByOrderByStartDateDesc().stream()
                .filter(t -> !t.getEndDate().isBefore(cutoff))
                .map(this::facts)
                .filter(f -> f.start() != null && !f.start().isBefore(cutoff))
                .toList();

        for (TripFacts f : facts) {
            ensureCountry(f);
        }

        Set<String> dismissed = new HashSet<>(jdbcTemplate.query(
                "SELECT trip_a, trip_b FROM trip_merge_dismissals",
                (rs, i) -> pairKey(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class))));

        // Two trips belong together when (strongest) their periods overlap or follow each other
        // within a few days — whatever the country, e.g. a stopover in Istanbul before Kairo —
        // or when they go to the same country and start within four weeks of each other.
        int n = facts.size();
        int[] parent = new int[n];
        for (int i = 0; i < n; i++) parent[i] = i;
        for (int a = 0; a < n; a++) {
            for (int b = a + 1; b < n; b++) {
                if (sharePeriod(facts.get(a), facts.get(b)) || sameCountryWithinWindow(facts.get(a), facts.get(b))) {
                    parent[find(parent, a)] = find(parent, b);
                }
            }
        }
        Map<Integer, List<TripFacts>> groups = new LinkedHashMap<>();
        for (int i = 0; i < n; i++) {
            groups.computeIfAbsent(find(parent, i), k -> new ArrayList<>()).add(facts.get(i));
        }

        List<MergeSuggestion> suggestions = new ArrayList<>();
        for (List<TripFacts> group : groups.values()) {
            if (group.size() >= 2 && !allPairsDismissed(group, dismissed)) {
                group.sort(Comparator.comparing(TripFacts::start));
                suggestions.add(toSuggestion(group));
            }
        }
        suggestions.sort(Comparator.comparing(MergeSuggestion::startDate));
        return suggestions;
    }

    private MergeSuggestion toSuggestion(List<TripFacts> group) {
        LocalDate start = mergedStart(group);
        LocalDate end = mergedEnd(group, start);
        TripFacts target = pickTarget(group);
        String countries = countryLabel(group, target);
        List<SuggestedTrip> trips = group.stream()
                .map(f -> new SuggestedTrip(f.trip().getId(), f.trip().getTitle(), f.trip().getDestination(),
                        f.start(), f.end() != null ? f.end() : f.start(), f.documentCount()))
                .toList();
        String title = (countries != null ? countries : target.trip().getTitle()) + " " + start.format(MONTH_YEAR);
        return new MergeSuggestion(countries != null ? countries : "dasselbe Ziel", title,
                start, end, target.trip().getId(), trips);
    }

    /** Periods overlap, or one starts at most GAP_DAYS after the other ends. */
    private static boolean sharePeriod(TripFacts a, TripFacts b) {
        LocalDate aEnd = a.end() != null ? a.end() : a.start();
        LocalDate bEnd = b.end() != null ? b.end() : b.start();
        return !a.start().isAfter(bEnd.plusDays(GAP_DAYS)) && !b.start().isAfter(aEnd.plusDays(GAP_DAYS));
    }

    private static boolean sameCountryWithinWindow(TripFacts a, TripFacts b) {
        String ca = knownCountry(a.trip());
        return ca != null && ca.equalsIgnoreCase(knownCountry(b.trip()))
                && Math.abs(ChronoUnit.DAYS.between(a.start(), b.start())) <= WINDOW_DAYS;
    }

    private static String knownCountry(Trip t) {
        String c = t.getCountry();
        return StringUtils.hasText(c) && !UNKNOWN_COUNTRY.equalsIgnoreCase(c) ? c.strip() : null;
    }

    /** Countries of the group, the target trip's first (e.g. "Ägypten & Türkei"); null if none known. */
    private static String countryLabel(List<TripFacts> group, TripFacts target) {
        LinkedHashSet<String> countries = new LinkedHashSet<>();
        Optional.ofNullable(knownCountry(target.trip())).ifPresent(countries::add);
        group.stream().sorted(Comparator.comparingInt(TripFacts::documentCount).reversed())
                .map(f -> knownCountry(f.trip())).filter(Objects::nonNull).forEach(countries::add);
        return countries.isEmpty() ? null : String.join(" & ", countries);
    }

    private static int find(int[] parent, int i) {
        while (parent[i] != i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    }

    public void dismiss(List<UUID> tripIds) {
        List<UUID> ids = tripIds.stream().distinct().sorted().toList();
        for (int a = 0; a < ids.size(); a++) {
            for (int b = a + 1; b < ids.size(); b++) {
                jdbcTemplate.update("""
                        INSERT INTO trip_merge_dismissals (trip_a, trip_b) VALUES (?, ?)
                        ON CONFLICT DO NOTHING""", ids.get(a), ids.get(b));
            }
        }
        log.info("Merge suggestion dismissed for trips {}", ids);
    }

    // ── Merge ─────────────────────────────────────────────────────────────────

    /**
     * Moves documents, flights, itinerary, packing list, key info and highlights of all given trips
     * into one of them (the one with most documents) and deletes the others.
     */
    @Transactional
    public Trip merge(List<UUID> tripIds, String title) {
        List<UUID> ids = tripIds.stream().distinct().toList();
        if (ids.size() < 2) {
            throw new IllegalArgumentException("Zum Zusammenführen braucht es mindestens zwei Reisen");
        }
        List<TripFacts> group = ids.stream()
                .map(id -> tripRepository.findById(id)
                        .orElseThrow(() -> new ResourceNotFoundException("Trip not found: " + id)))
                .map(this::facts)
                .toList();

        UUID target = pickTarget(group).trip().getId();
        List<UUID> sources = ids.stream().filter(id -> !id.equals(target)).toList();
        String in = sources.stream().map(id -> "?").collect(Collectors.joining(","));
        Object[] src = sources.toArray();

        LocalDate start = mergedStart(group);
        LocalDate end = mergedEnd(group, start);
        TripFacts targetFacts = pickTarget(group);
        String countries = countryLabel(group, targetFacts);
        String country = knownCountry(targetFacts.trip()) != null ? knownCountry(targetFacts.trip())
                : group.stream().map(f -> knownCountry(f.trip())).filter(Objects::nonNull).findFirst().orElse(null);
        String newTitle = StringUtils.hasText(title) ? title.strip()
                : (countries != null ? countries + " " + start.format(MONTH_YEAR) : targetFacts.trip().getTitle());
        String destination = countries != null ? countries : targetFacts.trip().getDestination();
        String cover = group.stream().map(f -> f.trip().getCoverPhotoUrl())
                .filter(StringUtils::hasText).findFirst().orElse(null);
        String description = group.stream().map(f -> f.trip().getDescription())
                .filter(StringUtils::hasText).distinct().collect(Collectors.joining("\n\n"));

        // Documents (a document may already be on the target trip)
        jdbcTemplate.update("DELETE FROM trip_documents WHERE trip_id IN (" + in + ") AND document_id IN "
                + "(SELECT document_id FROM trip_documents WHERE trip_id = ?)", append(src, target));
        jdbcTemplate.update("UPDATE trip_documents SET trip_id = ? WHERE trip_id IN (" + in + ")", prepend(target, src));

        // Flights / transport; the same flight booked in two documents appears once
        jdbcTemplate.update("UPDATE transport_legs SET trip_id = ? WHERE trip_id IN (" + in + ")", prepend(target, src));
        jdbcTemplate.update("""
                DELETE FROM transport_legs a USING transport_legs b
                WHERE a.trip_id = ? AND b.trip_id = ? AND a.id > b.id
                  AND a.flight_number IS NOT NULL AND upper(a.flight_number) = upper(b.flight_number)
                  AND (a.departure_at AT TIME ZONE 'Europe/Zurich')::date = (b.departure_at AT TIME ZONE 'Europe/Zurich')::date
                """, target, target);
        jdbcTemplate.update("""
                UPDATE transport_legs l SET position = r.rn - 1
                FROM (SELECT id, row_number() OVER (ORDER BY departure_at, position) AS rn
                      FROM transport_legs WHERE trip_id = ?) r
                WHERE l.id = r.id""", target);

        jdbcTemplate.update("UPDATE itinerary_entries SET trip_id = ? WHERE trip_id IN (" + in + ")", prepend(target, src));
        jdbcTemplate.update("UPDATE packing_items SET trip_id = ? WHERE trip_id IN (" + in + ")", prepend(target, src));

        jdbcTemplate.update("UPDATE trip_key_info SET trip_id = ? WHERE trip_id IN (" + in + ")", prepend(target, src));
        jdbcTemplate.update("""
                DELETE FROM trip_key_info a USING trip_key_info b
                WHERE a.trip_id = ? AND b.trip_id = ? AND a.id > b.id
                  AND lower(a.label) = lower(b.label) AND a.value = b.value""", target, target);

        jdbcTemplate.update("DELETE FROM trip_location_highlights WHERE trip_id IN (" + in + ") AND location IN "
                + "(SELECT location FROM trip_location_highlights WHERE trip_id = ?)", append(src, target));
        jdbcTemplate.update("UPDATE trip_location_highlights SET trip_id = ? WHERE trip_id IN (" + in + ")", prepend(target, src));

        jdbcTemplate.update("""
                UPDATE trips SET title = ?, destination = ?, country = ?, start_date = ?, end_date = ?,
                                 cover_photo_url = ?, description = ?, updated_at = now()
                WHERE id = ?""",
                newTitle, destination, country, start, end, cover,
                description.isEmpty() ? null : description, target);
        jdbcTemplate.update("DELETE FROM trips WHERE id IN (" + in + ")", src);

        entityManager.flush();
        entityManager.clear();
        log.info("Merged trips {} into {} ('{}', {} – {})", sources, target, newTitle, start, end);
        return tripRepository.findById(target).orElseThrow();
    }

    // ── Facts & country ───────────────────────────────────────────────────────

    private TripFacts facts(Trip trip) {
        UUID id = trip.getId();
        List<LocalDate[]> legDates = new ArrayList<>();
        List<LocalDate> implausibleDepartures = new ArrayList<>();
        List<String> legs = jdbcTemplate.query("""
                SELECT coalesce(flight_number, ''), from_location, to_location, departure_at, arrival_at
                FROM transport_legs WHERE trip_id = ? ORDER BY departure_at""",
                (rs, i) -> {
                    Timestamp depTs = rs.getTimestamp(4);
                    Timestamp arrTs = rs.getTimestamp(5);
                    LocalDate dep = toDate(depTs);
                    LocalDate arr = toDate(arrTs);
                    // A "flight" of more than 30 h has a misread date (e.g. the booking date) — ignore it
                    boolean plausible = depTs != null && (arrTs == null
                            || arrTs.getTime() - depTs.getTime() <= 30L * 3600 * 1000);
                    if (plausible) legDates.add(new LocalDate[]{dep, arr});
                    else if (dep != null) implausibleDepartures.add(dep);
                    return (rs.getString(1) + " " + rs.getString(2) + " → " + rs.getString(3) + " am " + dep).strip();
                }, id);
        List<String> filenames = jdbcTemplate.queryForList("""
                SELECT d.filename FROM trip_documents td JOIN documents d ON d.id = td.document_id
                WHERE td.trip_id = ? ORDER BY d.filename""", String.class, id);

        // Year-only fallback dates (1 Jan – 31 Dec) from the auto-linker say nothing about the trip.
        boolean yearSpan = ChronoUnit.DAYS.between(trip.getStartDate(), trip.getEndDate()) > 60
                && trip.getEndDate().getMonthValue() == 12 && trip.getEndDate().getDayOfMonth() == 31;
        boolean startIsJan1 = trip.getStartDate().getDayOfYear() == 1;

        // Only broken legs (e.g. arrival 8 days after departure)? Their departure is the best date we have.
        if (legDates.isEmpty()) {
            implausibleDepartures.forEach(d -> legDates.add(new LocalDate[]{d, d}));
        }

        LocalDate start;
        LocalDate end;
        if (!legDates.isEmpty()) {
            start = legDates.stream().map(d -> d[0]).filter(Objects::nonNull).min(Comparator.naturalOrder()).orElseThrow();
            end = legDates.stream().map(d -> d[1] != null ? d[1] : d[0]).max(Comparator.naturalOrder()).orElseThrow();
        } else {
            start = yearSpan && startIsJan1 ? null : trip.getStartDate();
            end = yearSpan ? null : trip.getEndDate();
        }
        return new TripFacts(trip, start, end, filenames.size(), legs, filenames);
    }

    /** Asks Claude Haiku once per trip for the destination country and stores it on the trip. */
    private void ensureCountry(TripFacts f) {
        Trip trip = f.trip();
        if (StringUtils.hasText(trip.getCountry()) || !anthropicChatService.isConfigured()) {
            return;
        }
        String prompt = "Reise: " + trip.getTitle() + "\nZiel laut App: " + trip.getDestination()
                + "\nFlüge:\n" + (f.legs().isEmpty() ? "(keine)" : String.join("\n", f.legs()))
                + "\nDokumente:\n" + (f.filenames().isEmpty() ? "(keine)" : String.join("\n", f.filenames()))
                + "\n\nIn welches Land geht die Reise?";
        try {
            var result = anthropicChatService.complete(COUNTRY_SYSTEM, prompt);
            String country = result.text().strip().replaceAll("[.\"']", "");
            if (country.length() > 60 || country.isBlank()) country = UNKNOWN_COUNTRY;
            jdbcTemplate.update("UPDATE trips SET country = ? WHERE id = ?", country, trip.getId());
            trip.setCountry(country);
            log.info("Trip '{}' → country '{}' (${})", trip.getTitle(), country, result.costUsd());
        } catch (Exception e) {
            log.warn("Country lookup for trip '{}' failed: {}", trip.getTitle(), e.getMessage());
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /** The trip with most documents keeps its id (photo, e-mail address); ties → earliest start. */
    private TripFacts pickTarget(List<TripFacts> group) {
        return group.stream()
                .max(Comparator.comparingInt(TripFacts::documentCount)
                        .thenComparing(f -> f.start() != null ? f.start() : f.trip().getStartDate(),
                                Comparator.reverseOrder()))
                .orElseThrow();
    }

    private LocalDate mergedStart(List<TripFacts> group) {
        return group.stream().map(f -> f.start() != null ? f.start() : f.trip().getStartDate())
                .min(Comparator.naturalOrder()).orElseThrow();
    }

    private LocalDate mergedEnd(List<TripFacts> group, LocalDate start) {
        LocalDate end = group.stream()
                .flatMap(f -> java.util.stream.Stream.of(f.start(), f.end()))
                .filter(Objects::nonNull)
                .max(Comparator.naturalOrder()).orElse(start);
        return end.isBefore(start) ? start : end;
    }

    private boolean allPairsDismissed(List<TripFacts> group, Set<String> dismissed) {
        for (int a = 0; a < group.size(); a++) {
            for (int b = a + 1; b < group.size(); b++) {
                if (!dismissed.contains(pairKey(group.get(a).trip().getId(), group.get(b).trip().getId()))) {
                    return false;
                }
            }
        }
        return true;
    }

    private static String pairKey(UUID a, UUID b) {
        return a.compareTo(b) < 0 ? a + "|" + b : b + "|" + a;
    }

    private static LocalDate toDate(Timestamp ts) {
        return ts == null ? null : ts.toInstant().atZone(ZURICH).toLocalDate();
    }

    private static Object[] prepend(Object first, Object[] rest) {
        Object[] out = new Object[rest.length + 1];
        out[0] = first;
        System.arraycopy(rest, 0, out, 1, rest.length);
        return out;
    }

    private static Object[] append(Object[] rest, Object last) {
        Object[] out = Arrays.copyOf(rest, rest.length + 1);
        out[rest.length] = last;
        return out;
    }
}
