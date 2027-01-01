package de.baier.familyadmin.travel;

import de.baier.familyadmin.documents.Document;

import de.baier.familyadmin.ai.AnthropicChatService;
import de.baier.familyadmin.ai.OllamaService;
import de.baier.familyadmin.documents.DocumentRepository;
import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserService;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
@Slf4j
@Transactional
public class TripAutoLinkerService {

    private static final Pattern JSON_PATTERN = Pattern.compile("\\{[\\s\\S]+\\}");
    private static final Pattern IATA_PATTERN = Pattern.compile("\\b([A-Z]{3})\\b");
    private static final Pattern DD_MM_PATTERN = Pattern.compile("(\\d{1,2})\\.(\\d{2})\\.");
    private static final Pattern FOLDER_YEAR_PATTERN = Pattern.compile("^(\\d{4})");
    /**
     * Flight number: 2-char IATA airline code (not both digits) or 3-letter ICAO code + 1–4 digits,
     * e.g. PC940, U21234, EZS1268. Booking codes like "3XQ7KP" or "QW5RTZ" do not match.
     */
    static final Pattern FLIGHT_NUMBER_PATTERN = Pattern.compile("^(?:[A-Z]{2,3}|[A-Z]\\d|\\d[A-Z])\\d{1,4}[A-Z]?$");
    /** Longer "flights" mean the LLM mixed up a date (e.g. took the booking date as departure). */
    private static final long MAX_FLIGHT_HOURS = 30;
    private static final int MAX_TEXT_FOR_LLM = 3_000;
    private static final int EXCERPT_STEP = 300;
    private static final List<String> BOOKING_KEYWORDS = List.of(
            "übernahme", "rückgabe", "abholung", "check-in", "check-out", "checkout",
            "arrival", "departure", "hotel", "flight", "flug", "buchungsnummer",
            "confirmation", "bestätigung", "abflug", "ankunft", "booking ref",
            "checkin", "pickup", "return", "reservation");

    private static final Map<String, Integer> DE_MONTHS = Map.ofEntries(
            Map.entry("jan", 1), Map.entry("feb", 2), Map.entry("mär", 3), Map.entry("mar", 3),
            Map.entry("apr", 4), Map.entry("mai", 5), Map.entry("jun", 6), Map.entry("jul", 7),
            Map.entry("aug", 8), Map.entry("sep", 9), Map.entry("okt", 10), Map.entry("nov", 11),
            Map.entry("dez", 12));

    private static final ZoneId ZURICH = ZoneId.of("Europe/Zurich");
    private static final DateTimeFormatter DT_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");

    private final OllamaService ollamaService;
    private final AnthropicChatService anthropicChatService;
    private final JdbcTemplate jdbcTemplate;
    private final TripDocumentRanker ranker;
    private final TripRepository tripRepository;
    private final TripDocumentRepository tripDocumentRepository;
    private final TransportLegRepository transportLegRepository;
    private final DocumentRepository documentRepository;
    private final UserService userService;
    private final ObjectMapper objectMapper;

    /**
     * Step 1: Ollama analysis — called OUTSIDE any @Transactional context so no DB connection is held
     * while waiting for the LLM. Returns empty if text is blank or LLM fails.
     */
    public Optional<TravelDocumentAnalysis> analyzeDocument(String extractedText, String folderSubcategory) {
        return analyzeWithOllama(extractedText, folderSubcategory);
    }

    /**
     * Step 2: DB work only — transaction is short because the slow Ollama call already happened.
     */
    public void autoLink(UUID documentId, Optional<TravelDocumentAnalysis> analysis,
                         String folderSubcategory, Integer folderYear, UUID uploaderId) {
        try {
            User uploader = userService.findById(uploaderId);

            String destination = resolveDestination(analysis, folderSubcategory);
            LocalDate startDate = resolveDate(analysis.map(TravelDocumentAnalysis::startDate).orElse(null), folderYear, true);
            LocalDate endDate   = resolveDate(analysis.map(TravelDocumentAnalysis::endDate).orElse(null), folderYear, false);

            // A trip folder whose other documents already belong to a trip: that trip, whatever the LLM says
            Optional<UUID> folderTrip = folderTrip("Reisen", folderSubcategory, folderYear, documentId);
            if (folderTrip.isPresent()) {
                Trip trip = tripRepository.findById(folderTrip.get()).orElseThrow();
                log.info("Document {} is in the folder of trip '{}'", documentId, trip.getTitle());
                applyToTrip(trip, documentId, analysis);
                return;
            }

            // Already on a trip (e.g. merged by hand): keep it there, only add what the document describes
            Optional<UUID> linked = jdbcTemplate.queryForList(
                    "SELECT trip_id FROM trip_documents WHERE document_id = ?", UUID.class, documentId).stream().findFirst();
            if (linked.isPresent()) {
                applyToTrip(tripRepository.findById(linked.get()).orElseThrow(), documentId, analysis);
                return;
            }

            if (isPastTrip(startDate, endDate, folderYear, folderSubcategory)) {
                log.info("Document {} belongs to a past trip (folder={}, year={}, start={}), skipping auto-link",
                        documentId, folderSubcategory, folderYear, startDate);
                return;
            }

            if (destination == null) {
                log.info("Document {} (trip folder): no destination resolvable, skipping auto-link", documentId);
                return;
            }

            Trip trip = findOrCreateTrip(destination, folderSubcategory, startDate, endDate, analysis, uploader);
            applyToTrip(trip, documentId, analysis);

        } catch (Exception e) {
            log.error("Trip auto-linking failed for document {}: {}", documentId, e.getMessage(), e);
        }
    }

    /**
     * Links the document to the trip (moving an existing link to another trip) and adds the
     * flight, accommodation or car rental it describes; a cancellation removes the flight.
     */
    public void applyToTrip(Trip detached, UUID documentId, Optional<TravelDocumentAnalysis> analysis) {
        // Callers may pass a trip loaded elsewhere; key infos are lazy, so work on a managed copy
        Trip trip = tripRepository.findById(detached.getId()).orElseThrow();
        Document doc = documentRepository.findById(documentId)
                .orElseThrow(() -> new IllegalStateException("Document not found: " + documentId));
        List<UUID> previousTrips = jdbcTemplate.queryForList(
                "SELECT trip_id FROM trip_documents WHERE document_id = ? AND trip_id <> ?", UUID.class,
                documentId, trip.getId());
        int moved = jdbcTemplate.update("DELETE FROM trip_documents WHERE document_id = ? AND trip_id <> ?",
                documentId, trip.getId());
        previousTrips.forEach(ranker::recompute);
        if (tripDocumentRepository.findByTripIdAndDocumentId(trip.getId(), documentId).isEmpty()) {
            tripDocumentRepository.save(TripDocument.builder().trip(trip).document(doc).build());
            log.info("Linked document '{}' to trip '{}'{}", doc.getFilename(), trip.getTitle(),
                    moved > 0 ? " (moved from another trip)" : "");
        }

        // flush the new link before the JDBC updates below see it
        tripDocumentRepository.flush();
        if (analysis.isEmpty()) ranker.markUnreadable(trip.getId(), documentId);
        analysis.ifPresent(a -> {
            ranker.classify(trip.getId(), documentId, a);
            String type = a.documentType();
            log.debug("Document {} LLM type: {}", documentId, type);
            if ("cancellation".equals(type)) {
                removeCancelledFlight(trip, a.flight(), doc.getFilename());
            } else if ("flight".equals(type) && a.flight() != null) {
                addFlightEntry(trip, a.flight());
            } else if ("accommodation".equals(type) && a.accommodation() != null) {
                addAccommodationKeyInfo(trip, a.accommodation());
            } else if ("car_rental".equals(type)) {
                addCarRentalKeyInfo(trip, a);
            } else {
                log.info("Document {} classified as '{}' — no structured entry created", documentId, type);
            }
        });
        ranker.recompute(trip.getId());
    }

    /** Only records which booking the document belongs to (for documents already on the trip). */
    public void classifyOnTrip(UUID tripId, UUID documentId, Optional<TravelDocumentAnalysis> analysis) {
        analysis.ifPresentOrElse(a -> ranker.classify(tripId, documentId, a),
                () -> ranker.markUnreadable(tripId, documentId));
        ranker.recompute(tripId);
    }

    /**
     * The trip most other documents of the same folder belong to (ties: the most recently created
     * trip), or empty when none of them is linked. {@code excludeDocumentId} may be null.
     */
    public Optional<UUID> folderTrip(String category, String subcategory, Integer year, UUID excludeDocumentId) {
        if (!StringUtils.hasText(subcategory)) return Optional.empty();
        List<UUID> ids = jdbcTemplate.queryForList("""
                SELECT td.trip_id FROM documents d
                JOIN trip_documents td ON td.document_id = d.id
                JOIN trips t ON t.id = td.trip_id
                WHERE d.category = ? AND d.subcategory = ? AND d.year IS NOT DISTINCT FROM ?
                  AND d.id IS DISTINCT FROM ?
                GROUP BY td.trip_id, t.created_at
                ORDER BY count(*) DESC, t.created_at DESC
                LIMIT 1""", UUID.class, category, subcategory, year, excludeDocumentId);
        return ids.stream().findFirst();
    }

    private void removeCancelledFlight(Trip trip, TravelDocumentAnalysis.FlightInfo f, String filename) {
        String flightNum = f != null && StringUtils.hasText(f.flightNumber())
                ? f.flightNumber().toUpperCase().replaceAll("\\s+", "") : null;
        if (flightNum == null || !FLIGHT_NUMBER_PATTERN.matcher(flightNum).matches()) {
            log.info("Cancellation '{}' names no flight number, trip '{}' unchanged", filename, trip.getTitle());
            return;
        }
        int removed = jdbcTemplate.update(
                "DELETE FROM transport_legs WHERE trip_id = ? AND upper(flight_number) = ?", trip.getId(), flightNum);
        log.info("Cancellation '{}': removed {} leg(s) {} from trip '{}'", filename, removed, flightNum, trip.getTitle());
    }

    // ── LLM Analysis ──────────────────────────────────────────────────────────

    private Optional<TravelDocumentAnalysis> analyzeWithOllama(String text, String folderHint) {
        if (!StringUtils.hasText(text)) {
            return Optional.empty();
        }
        String excerpt = text.length() > MAX_TEXT_FOR_LLM ? extractRelevantExcerpt(text) : text;
        String prompt = buildPrompt(excerpt, folderHint);
        if (anthropicChatService.isConfigured()) {
            try {
                var result = anthropicChatService.complete(
                        "You extract structured data from travel documents and answer with JSON only.", prompt);
                log.info("Travel analysis with Claude ({}): ${}", anthropicChatService.model(), result.costUsd());
                return parseAnalysis(result.text());
            } catch (Exception e) {
                log.warn("Claude travel analysis failed, falling back to Ollama: {}", e.getMessage());
            }
        }
        try {
            String response = ollamaService.generate(prompt);
            return parseAnalysis(response);
        } catch (Exception e) {
            log.warn("Ollama travel analysis failed: {}", e.getMessage());
            return Optional.empty();
        }
    }

    /**
     * Slides a window of MAX_TEXT_FOR_LLM chars through the text and returns the window
     * with the highest density of booking-related keywords. Falls back to the start if
     * no keywords are found (e.g. scanned/image document with little text).
     */
    private String extractRelevantExcerpt(String text) {
        String lower = text.toLowerCase();
        int bestStart = 0;
        int bestScore = -1;
        for (int start = 0; start + MAX_TEXT_FOR_LLM <= text.length(); start += EXCERPT_STEP) {
            String window = lower.substring(start, start + MAX_TEXT_FOR_LLM);
            int score = BOOKING_KEYWORDS.stream().mapToInt(kw -> {
                int count = 0, idx = 0;
                while ((idx = window.indexOf(kw, idx)) != -1) { count++; idx += kw.length(); }
                return count;
            }).sum();
            if (score > bestScore) { bestScore = score; bestStart = start; }
        }
        return text.substring(bestStart, Math.min(bestStart + MAX_TEXT_FOR_LLM, text.length()));
    }

    private String buildPrompt(String text, String folderHint) {
        String hint = StringUtils.hasText(folderHint) ? " The document is likely about a trip to \"" + folderHint + "\"." : "";
        return """
                Analyze this travel document and extract structured information.%s
                Respond with ONLY a JSON object. No explanation, no markdown, no code fences.

                IMPORTANT: If the document is a flight booking confirmation, e-ticket, itinerary, or receipt from any airline booking site (FlightNetwork, Check24, Expedia, etc.), set documentType to "flight".
                If the document mentions car, campervan, motorhome, or vehicle rental, set documentType to "car_rental".
                If the document confirms a CANCELLATION (Stornobestätigung, cancellation confirmation, booking cancelled, refund of a cancelled flight), set documentType to "cancellation" and put the cancelled flight's number into "flight". A mere schedule change or re-accommodation offer is NOT a cancellation.
                A booking confirmation, e-ticket or itinerary of a FLIGHT is "flight" even if it also lists the passengers' home address; never report a home address as accommodation.
                If the document mentions hotel, apartment, hostel, holiday park, caravan park, resort, campground, Airbnb, guest house, or any accommodation/lodging booking, set documentType to "accommodation".

                Document:
                %s

                JSON structure:
                {
                  "documentType": "flight" or "accommodation" or "car_rental" or "cancellation" or "general" or "not_travel",
                  "documentRole": "ticket" (e-ticket, itinerary/Reiseroute, boarding pass, voucher) or "confirmation" (booking confirmation, reservation details) or "invoice" (invoice, receipt, payment confirmation) or "info" (messages, important information, schedule changes) or "cancellation",
                  "bookingReference": "the provider's booking/confirmation number (PNR, Trip.com Buchungsnummer, Booking.com confirmation number) or null",
                  "tripTitle": "short descriptive trip name",
                  "destination": "main destination city or country where the travellers stay, ALWAYS its German name (e.g. Kairo, Hurghada, Mailand, Lissabon), even if the document is in English. NEVER the home airport (Basel, Mulhouse, Zürich): for a flight back home (e.g. Hurghada → Basel) use the departure city (Hurghada)",
                  "startDate": "YYYY-MM-DD or null",
                  "endDate": "YYYY-MM-DD or null",
                  "flight": {
                    "flightNumber": "e.g. LH1234 or null",
                    "airline": "airline name or null",
                    "departureAirport": "3-letter IATA code of the departure AIRPORT (e.g. CAI), never a terminal",
                    "arrivalAirport": "3-letter IATA code of the arrival AIRPORT (e.g. HRG), never a terminal",
                    "departureDateTime": "YYYY-MM-DDTHH:MM or null",
                    "arrivalDateTime": "YYYY-MM-DDTHH:MM or null"
                  },
                  "accommodation": {
                    "hotelName": "hotel or apartment name or null",
                    "address": "address or null",
                    "checkinDate": "YYYY-MM-DD or null",
                    "checkoutDate": "YYYY-MM-DD or null",
                    "confirmationNumber": "booking ref or null"
                  },
                  "carRental": {
                    "company": "rental company name or null",
                    "vehicleType": "vehicle description or null",
                    "pickupDate": "YYYY-MM-DD or null",
                    "returnDate": "YYYY-MM-DD or null",
                    "pickupLocation": "city or address or null",
                    "returnLocation": "city or address or null",
                    "confirmationNumber": "booking ref or null"
                  }
                }
                Set "flight" to null if not a flight document. Set "accommodation" to null if not accommodation. Set "carRental" to null if not a car/vehicle rental.
                """.formatted(hint, text);
    }

    private Optional<TravelDocumentAnalysis> parseAnalysis(String raw) {
        Matcher m = JSON_PATTERN.matcher(raw);
        if (!m.find()) {
            log.debug("No JSON block found in LLM response");
            return Optional.empty();
        }
        try {
            TravelDocumentAnalysis a = objectMapper.readValue(m.group(), TravelDocumentAnalysis.class);
            if ("not_travel".equals(a.documentType())) {
                return Optional.empty();
            }
            return Optional.of(a);
        } catch (Exception e) {
            log.debug("JSON parse failed: {}", e.getMessage());
            return Optional.empty();
        }
    }

    // ── Trip find/create ───────────────────────────────────────────────────────

    private Trip findOrCreateTrip(String destination, String folderSubcategory,
                                   LocalDate startDate, LocalDate endDate,
                                   Optional<TravelDocumentAnalysis> analysis, User uploader) {
        List<Trip> all = tripRepository.findAllByOrderByStartDateDesc();

        // 1. Look for folder subcategory match (exact or folder contains destination)
        if (StringUtils.hasText(folderSubcategory)) {
            String folderLower = folderSubcategory.toLowerCase();
            for (Trip t : all) {
                boolean nameMatch = t.getTitle().equalsIgnoreCase(folderSubcategory)
                        || t.getDestination().equalsIgnoreCase(folderSubcategory)
                        || (StringUtils.hasText(t.getDestination())
                            && folderLower.contains(t.getDestination().toLowerCase()));
                if (nameMatch && (startDate == null || datesOverlap(t, startDate, endDate))) {
                    log.info("Matched existing trip '{}' by folder name", t.getTitle());
                    return t;
                }
            }
        }

        // 2. Same flight (number or arrival airport) already on a trip with overlapping dates —
        //    catches the same booking in two languages ("Cairo" vs. "Kairo")
        TravelDocumentAnalysis.FlightInfo flight = analysis.map(TravelDocumentAnalysis::flight).orElse(null);
        if (flight != null && startDate != null) {
            String flightNum = StringUtils.hasText(flight.flightNumber())
                    ? flight.flightNumber().toUpperCase().replaceAll("\\s+", "") : null;
            String arrCode = extractIata(flight.arrivalAirport());
            for (Trip t : all) {
                if (!datesOverlap(t, startDate, endDate)) continue;
                boolean sameFlight = transportLegRepository.findByTripIdOrderByDepartureAtAscPositionAsc(t.getId())
                        .stream().anyMatch(leg ->
                                (flightNum != null && flightNum.equalsIgnoreCase(leg.getFlightNumber()))
                                || containsIata(leg.getToLocation(), arrCode));
                if (sameFlight) {
                    log.info("Matched existing trip '{}' by flight {} / {}", t.getTitle(), flightNum, arrCode);
                    return t;
                }
            }
        }

        // 3. Partial destination match + date overlap
        for (Trip t : all) {
            boolean destMatch = destination != null &&
                    (contains(t.getDestination(), destination) || contains(destination, t.getDestination()));
            boolean dateMatch = startDate == null || datesOverlap(t, startDate, endDate);
            if (destMatch && dateMatch) {
                log.info("Matched existing trip '{}' by destination+date", t.getTitle());
                return t;
            }
        }

        // 4. Create new trip
        String title = analysis.map(TravelDocumentAnalysis::tripTitle).filter(StringUtils::hasText)
                .orElseGet(() -> {
                    String base = StringUtils.hasText(folderSubcategory) ? folderSubcategory : destination;
                    return startDate != null ? base + " " + startDate.getYear() : base;
                });
        LocalDate sd = startDate != null ? startDate : LocalDate.now();
        LocalDate ed = endDate != null ? endDate : sd.plusDays(7);

        Trip created = tripRepository.save(Trip.builder()
                .title(title)
                .destination(destination != null ? destination : (folderSubcategory != null ? folderSubcategory : "Unbekannt"))
                .startDate(sd)
                .endDate(ed)
                .createdBy(uploader)
                .build());
        log.info("Created new trip '{}'", created.getTitle());
        return created;
    }

    // ── Entry creation ─────────────────────────────────────────────────────────

    private void addFlightEntry(Trip trip, TravelDocumentAnalysis.FlightInfo f) {
        String depCode = extractIata(f.departureAirport());
        String arrCode = extractIata(f.arrivalAirport());
        String flightNum = StringUtils.hasText(f.flightNumber())
                ? f.flightNumber().toUpperCase().replaceAll("\\s+", "") : null;
        if (flightNum != null && !FLIGHT_NUMBER_PATTERN.matcher(flightNum).matches()) {
            // e.g. a booking code like "3XQ7KP" taken for a flight number
            log.info("'{}' is no flight number (booking code?), ignored", flightNum);
            flightNum = null;
        }

        if (flightNum != null && ranker.flightCancelled(trip.getId(), flightNum)) {
            log.info("Flight {} was cancelled (cancellation on trip '{}'), no transport leg created", flightNum, trip.getTitle());
            return;
        }

        // Only real flights: a flight number and both airports as IATA codes — guessed legs
        // ("HUR → KRR" without number, terminals "T3 → T2") did more harm than good
        if (flightNum == null) {
            log.info("Flight in trip '{}' has no valid flight number, no transport leg created", trip.getTitle());
            return;
        }
        if (extractIata(txt(f.departureAirport())) == null || extractIata(txt(f.arrivalAirport())) == null
                || isTerminal(f.departureAirport()) || isTerminal(f.arrivalAirport())) {
            log.info("Flight {} in trip '{}' has no clear airports ({} → {}), no transport leg created",
                    flightNum, trip.getTitle(), f.departureAirport(), f.arrivalAirport());
            return;
        }

        // No invented dates: without a departure time the trip start (often a year-only fallback)
        // used to become the departure.
        Instant dep = toInstant(f.departureDateTime(), null);
        Instant arr = toInstant(f.arrivalDateTime(), null);
        if (dep == null && arr == null) {
            log.info("Flight {} ({} → {}) has no date/time, no transport leg created",
                    flightNum, f.departureAirport(), f.arrivalAirport());
            return;
        }
        if (dep == null) dep = arr.minusSeconds(3600);
        if (arr != null && arr.isAfter(dep.plusSeconds(MAX_FLIGHT_HOURS * 3600))) {
            log.info("Flight {} would take {} h ({} → {}): a date was misread (booking date?), no transport leg created",
                    flightNum, java.time.Duration.between(dep, arr).toHours(), dep, arr);
            return;
        }
        if (arr == null || !arr.isAfter(dep)) arr = dep.plusSeconds(3600);
        final String fn = flightNum;
        final Instant depAt = dep;

        // Deduplicate by flight number, IATA route or departure time (the same flight with
        // misread airports, e.g. "EWR → IST" next to "BSL → SAW" at the same minute)
        boolean exists = transportLegRepository.findByTripIdOrderByDepartureAtAscPositionAsc(trip.getId())
                .stream().anyMatch(leg -> {
                    if (fn != null && fn.equalsIgnoreCase(leg.getFlightNumber())) return true;
                    if (leg.getDepartureAt() != null
                            && Math.abs(java.time.Duration.between(leg.getDepartureAt(), depAt).toMinutes()) <= 60) return true;
                    return depCode != null && arrCode != null
                            && containsIata(leg.getFromLocation(), depCode)
                            && containsIata(leg.getToLocation(), arrCode);
                });
        if (exists) {
            log.debug("Transport leg for {} ({} → {}) already exists, skipping", flightNum,
                    f.departureAirport(), f.arrivalAirport());
            return;
        }

        int position = transportLegRepository.findByTripIdOrderByDepartureAtAscPositionAsc(trip.getId()).size();

        transportLegRepository.save(TransportLeg.builder()
                .trip(trip)
                .type(TransportType.FLIGHT)
                .fromLocation(StringUtils.hasText(f.departureAirport()) ? f.departureAirport() : "?")
                .toLocation(StringUtils.hasText(f.arrivalAirport()) ? f.arrivalAirport() : "?")
                .departureAt(dep)
                .arrivalAt(arr)
                .carrier(f.airline())
                .flightNumber(flightNum)
                .position(position)
                .build());
        log.info("Auto-linked transport leg {} {} → {} to trip '{}'",
                flightNum, f.departureAirport(), f.arrivalAirport(), trip.getTitle());
    }

    private boolean containsIata(String location, String iata) {
        return location != null && iata != null && location.toUpperCase().contains(iata.toUpperCase());
    }

    private Instant toInstant(String localDateTime, LocalDate fallbackDate) {
        if (StringUtils.hasText(localDateTime)) {
            try {
                String s = localDateTime.length() > 16 ? localDateTime.substring(0, 16) : localDateTime;
                if (s.length() == 10) {
                    // date without time: noon, so the day stays right in every time zone
                    return LocalDate.parse(s).atTime(12, 0).atZone(ZURICH).toInstant();
                }
                return LocalDateTime.parse(s, DT_FMT).atZone(ZURICH).toInstant();
            } catch (Exception ignored) {}
        }
        if (fallbackDate != null) {
            return fallbackDate.atStartOfDay(ZURICH).toInstant();
        }
        return null;
    }

    private void addAccommodationKeyInfo(Trip trip, TravelDocumentAnalysis.AccommodationInfo a) {
        String label = txt(a.hotelName());
        if (label == null) {
            log.info("Accommodation without hotel name in trip '{}', no entry created", trip.getTitle());
            return;
        }
        StringBuilder val = new StringBuilder();
        if (txt(a.address()) != null) val.append(a.address()).append("\n");
        if (txt(a.checkinDate()) != null) val.append("Check-in: ").append(a.checkinDate()).append("\n");
        if (txt(a.checkoutDate()) != null) val.append("Check-out: ").append(a.checkoutDate()).append("\n");
        if (txt(a.confirmationNumber()) != null) val.append("Buchung: ").append(a.confirmationNumber()).append("\n");
        String value = val.toString().strip();

        // One entry per hotel; the booking confirmation (with its number) replaces a message's entry
        String hotelKey = TripDocumentRanker.key(label, 200);
        // "Hotel X" and "Hotel X (Junior Suite mit Meerblick)" are the same hotel
        Optional<TripKeyInfo> existing = trip.getKeyInfos().stream()
                .filter(k -> {
                    String other = TripDocumentRanker.key(k.getLabel(), 200);
                    return other != null && (other.startsWith(hotelKey) || hotelKey.startsWith(other));
                }).findFirst();
        if (existing.isPresent()) {
            TripKeyInfo k = existing.get();
            if (!k.getValue().contains("Buchung:") && value.contains("Buchung:")) {
                k.setValue(value);
                tripRepository.save(trip);
                log.info("Updated accommodation '{}' in trip '{}' from its booking confirmation", label, trip.getTitle());
            }
            return;
        }
        addKeyInfo(trip, label, value, trip.getKeyInfos().size());
        log.info("Added accommodation '{}' to trip '{}'", label, trip.getTitle());
    }

    /** The LLM writes "null" as text now and then: that is no value. */
    private static String txt(String s) {
        return StringUtils.hasText(s) && !"null".equalsIgnoreCase(s.strip()) ? s.strip() : null;
    }

    private static boolean isTerminal(String airport) {
        return airport != null && airport.strip().matches("(?i)(terminal\\s*)?T?\\d[A-Z]?");
    }

    private void addCarRentalKeyInfo(Trip trip, TravelDocumentAnalysis a) {
        String label = "Mietwagen";
        if (keyInfoExists(trip, label)) return;
        StringBuilder val = new StringBuilder();
        TravelDocumentAnalysis.CarRentalInfo cr = a.carRental();
        if (cr != null) {
            if (StringUtils.hasText(cr.company())) val.append(cr.company()).append("\n");
            if (StringUtils.hasText(cr.vehicleType())) val.append(cr.vehicleType()).append("\n");
            if (StringUtils.hasText(cr.pickupDate())) val.append("Abholung: ").append(cr.pickupDate());
            if (StringUtils.hasText(cr.pickupLocation())) val.append(" – ").append(cr.pickupLocation());
            if (StringUtils.hasText(cr.pickupDate()) || StringUtils.hasText(cr.pickupLocation())) val.append("\n");
            if (StringUtils.hasText(cr.returnDate())) val.append("Rückgabe: ").append(cr.returnDate());
            if (StringUtils.hasText(cr.returnLocation())) val.append(" – ").append(cr.returnLocation());
            if (StringUtils.hasText(cr.returnDate()) || StringUtils.hasText(cr.returnLocation())) val.append("\n");
            if (StringUtils.hasText(cr.confirmationNumber())) val.append("Buchung: ").append(cr.confirmationNumber()).append("\n");
        }
        if (val.isEmpty() && StringUtils.hasText(a.destination())) val.append("Ziel: ").append(a.destination());
        if (val.isEmpty()) val.append("Details im Dokument");
        addKeyInfo(trip, label, val.toString().strip(), trip.getKeyInfos().size());
        log.info("Added car rental info to trip '{}'", trip.getTitle());
    }

    private void addKeyInfo(Trip trip, String label, String value, int position) {
        trip.getKeyInfos().add(TripKeyInfo.builder()
                .trip(trip).label(label).value(value).position(position).build());
        tripRepository.save(trip);
    }

    private boolean keyInfoExists(Trip trip, String label) {
        return trip.getKeyInfos().stream()
                .anyMatch(k -> k.getLabel().equalsIgnoreCase(label));
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private boolean isPastTrip(LocalDate startDate, LocalDate endDate, Integer folderYear, String folderSubcategory) {
        LocalDate today = LocalDate.now();
        // 1. Explicit dates from LLM are most reliable
        if (endDate != null) return endDate.isBefore(today);
        if (startDate != null) return startDate.isBefore(today.minusDays(30));
        // 2. Try to extract month (and day) from German folder name like "01_Berlin_Mai_2026" or "4_Australien_10.08._02.09.2026"
        LocalDate folderDate = parseFolderStartDate(folderSubcategory, folderYear);
        if (folderDate != null) return folderDate.isBefore(today.minusDays(30));
        // 3. Year-only fallback: strictly past years
        if (folderYear != null) return folderYear < today.getYear();
        return false;
    }

    /**
     * Extracts an approximate start date from a folder name.
     * Understands German month abbreviations (Mai, Jun, …) and DD.MM. patterns.
     * Also detects folders that open with a year (e.g. "2015 und älter") and treats them as very old.
     */
    private LocalDate parseFolderStartDate(String folder, Integer folderYear) {
        if (!StringUtils.hasText(folder)) return null;
        LocalDate today = LocalDate.now();

        // Folder starts with 4-digit year < 2 years ago → treat as old
        Matcher yearStart = FOLDER_YEAR_PATTERN.matcher(folder);
        if (yearStart.find()) {
            int yr = Integer.parseInt(yearStart.group(1));
            if (yr < today.getYear() - 1) return LocalDate.of(yr, 12, 31);
        }

        int yr = folderYear != null ? folderYear : today.getYear();

        // German month name (3-letter prefix)
        String lower = folder.toLowerCase();
        for (Map.Entry<String, Integer> e : DE_MONTHS.entrySet()) {
            if (lower.contains(e.getKey())) {
                return LocalDate.of(yr, e.getValue(), 1);
            }
        }

        // DD.MM. date pattern — first occurrence is the start date
        Matcher dm = DD_MM_PATTERN.matcher(folder);
        if (dm.find()) {
            int day = Integer.parseInt(dm.group(1));
            int month = Integer.parseInt(dm.group(2));
            try { return LocalDate.of(yr, month, day); } catch (Exception ignore) {}
        }

        return null;
    }

    private String extractIata(String airport) {
        if (!StringUtils.hasText(airport)) return null;
        Matcher m = IATA_PATTERN.matcher(airport.toUpperCase());
        return m.find() ? m.group(1) : null;
    }

    private String resolveDestination(Optional<TravelDocumentAnalysis> analysis, String folderSubcategory) {
        return analysis.map(TravelDocumentAnalysis::destination)
                .filter(StringUtils::hasText)
                .orElse(folderSubcategory);
    }

    private LocalDate resolveDate(String dateStr, Integer folderYear, boolean isStart) {
        LocalDate parsed = parseLocalDate(dateStr);
        if (parsed != null) return parsed;
        if (folderYear != null) {
            return isStart ? LocalDate.of(folderYear, 1, 1) : LocalDate.of(folderYear, 12, 31);
        }
        return null;
    }

    private LocalDate parseLocalDate(String s) {
        if (!StringUtils.hasText(s)) return null;
        try { return LocalDate.parse(s.length() > 10 ? s.substring(0, 10) : s); }
        catch (DateTimeParseException e) { return null; }
    }

    private boolean datesOverlap(Trip t, LocalDate start, LocalDate end) {
        if (start == null) return true;
        LocalDate tripEnd = end != null ? end : start;
        return !t.getStartDate().isAfter(tripEnd) && !t.getEndDate().isBefore(start);
    }

    private boolean contains(String haystack, String needle) {
        return haystack != null && needle != null
                && normalize(haystack).contains(normalize(needle));
    }

    /** Lower case without diacritics, so "Zürich" matches "Zurich". */
    private static String normalize(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase().strip();
    }
}
