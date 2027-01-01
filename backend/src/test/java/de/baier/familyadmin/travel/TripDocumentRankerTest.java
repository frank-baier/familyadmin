package de.baier.familyadmin.travel;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;

class TripDocumentRankerTest {

    private final List<TripDocumentRanker.Row> rows = new ArrayList<>();
    private final Map<String, UUID> ids = new HashMap<>();

    private void doc(String filename, String type, String ref, String role, String flight, String hotel) {
        UUID id = UUID.randomUUID();
        ids.put(filename, id);
        rows.add(new TripDocumentRanker.Row(id, filename, type, Instant.now(), ref, role, flight, hotel, true));
    }

    @Test
    void showsOneDocumentPerBooking() {
        // Reiseportal flight: itinerary in German wins over English copy, confirmation, payment, info
        doc("Reiseportal_Reiseroute Flug Zürich-Kairo_Airline_01.2027.pdf", "application/pdf", "TC9876", "ticket", "CD567", null);
        doc("Reiseportal_Reiseroute Flug Zürich-Kairo_Airline_englisch_01.2027.pdf", "application/pdf", "TC9876", "ticket", "CD567", null);
        doc("Reiseportal_Buchungsbestätigung Flug Zürich-Kairo_Airline_12.2026.txt", "text/plain", "TC9876", "confirmation", "CD567", null);
        doc("Reiseportal_Zahlungsbestätigung Flug Zürich-Kairo_Airline_12.2026.txt", "text/plain", null, "invoice", "CD567", null);
        // Broker booking that was cancelled: the cancellation is shown
        doc("Broker_Buchungsbestätigung Flug Hurghada-Zürich_02.2027.txt", "text/plain", "XY1ABC", "confirmation", "AB1234", null);
        doc("Broker_Flugänderung Flug Hurghada-Zürich_XY1ABC_02.2027.txt", "text/plain", "XY1ABC", "info", "AB1234", null);
        doc("Broker_Stornobestätigung Flug Hurghada-Zürich_XY1ABC_12.2026.txt", "text/plain", "XY1ABC", "cancellation", null, null);
        // Hotel: confirmation, message and receipt share the hotel name
        doc("Hotelportal_Buchungsbestätigung Hotel Kairo_12.2026.txt", "text/plain", "1112223334", "confirmation", null, "NILEVIEWHOTEL");
        doc("Hotelportal_Nachricht Hotel Kairo Check-in-Zeit_12.2026.txt", "text/plain", null, "info", null, "NILEVIEWHOTEL");
        // Not classified yet: stays visible
        doc("Re_Reiseportal_Flug Istanbul-Kairo_Airline_12.2026.pdf", "application/pdf", null, null, null, null);

        Set<UUID> shown = TripDocumentRanker.choosePrimaries(rows);

        assertThat(shown).containsExactlyInAnyOrder(
                ids.get("Reiseportal_Reiseroute Flug Zürich-Kairo_Airline_01.2027.pdf"),
                ids.get("Broker_Stornobestätigung Flug Hurghada-Zürich_XY1ABC_12.2026.txt"),
                ids.get("Hotelportal_Buchungsbestätigung Hotel Kairo_12.2026.txt"),
                ids.get("Re_Reiseportal_Flug Istanbul-Kairo_Airline_12.2026.pdf"));
    }

    @Test
    void groupsByTheBookingInTheFileNameWhenTheAnalysisDisagrees() {
        // Analysis gave per-passenger numbers and no flight for the cancellation, wrong roles
        doc("Broker_Buchungsbestätigung Flug Hurghada-Zürich_Airline_02.2027.txt", "text/plain", "5550001", "ticket", "AB1234", null);
        doc("Broker_Stornobestätigung Flug Hurghada-Zürich_Airline_XY1ABC_12.2026.txt", "text/plain", "5550009", "info", null, null);
        doc("Hotelportal_Buchungsbestätigung Hotel Kairo_12.2026.txt", "text/plain", null, "info", null, null);
        doc("Hotelportal_Nachricht Hotel Kairo Check-in-Zeit_12.2026.txt", "text/plain", "1112223334", "info", null, "NILEVIEWHOTEL");
        doc("Reiseportal_Buchungsbestätigung Flug Zürich-Kairo_Airline_12.2026.txt", "text/plain", null, "info", null, null);
        doc("Re_Reiseportal_Flug Zürich-Kairo_Airline_12.2026.pdf", "application/pdf", "TC9876", "invoice", "CD567", null);
        // Another airline for the same route is another booking
        doc("OtherAir_Buchungsbestätigung Flug Hurghada-Zürich_QQ1_12.2026.txt", "text/plain", null, "info", null, null);

        var groups = TripDocumentRanker.groups(rows);
        Set<UUID> shown = TripDocumentRanker.choosePrimaries(rows);

        assertThat(groups).hasSize(4);
        assertThat(shown).containsExactlyInAnyOrder(
                ids.get("Broker_Stornobestätigung Flug Hurghada-Zürich_Airline_XY1ABC_12.2026.txt"),
                ids.get("Hotelportal_Buchungsbestätigung Hotel Kairo_12.2026.txt"),
                ids.get("Reiseportal_Buchungsbestätigung Flug Zürich-Kairo_Airline_12.2026.txt"),
                ids.get("OtherAir_Buchungsbestätigung Flug Hurghada-Zürich_QQ1_12.2026.txt"));
        assertThat(TripDocumentRanker.cancelledFlights(groups)).containsExactly("AB1234");
    }

    @Test
    void readsBookingAndRoleFromFileNames() {
        assertThat(TripDocumentRanker.filenameBooking("Re_Reiseportal_Zahlungsbestätigung Flug Zürich-Kairo_Airline_12.2026.txt"))
                .isEqualTo("REISEPORTAL|FLUG|ZURICHKAIRO");
        assertThat(TripDocumentRanker.filenameBooking("Scan_2026-01-01.pdf")).isNull();
        assertThat(TripDocumentRanker.filenameRole("X_Stornobestätigung Flug A-B.txt")).isEqualTo("cancellation");
        assertThat(TripDocumentRanker.filenameRole("X_Zahlungsbestätigung Flug A-B.txt")).isEqualTo("invoice");
        assertThat(TripDocumentRanker.filenameRole("X_Reiseroute Flug A-B_englisch.pdf")).isEqualTo("ticket");
        assertThat(TripDocumentRanker.filenameRole("X_Reservierungsdetails Flug A-B.txt")).isEqualTo("confirmation");
        assertThat(TripDocumentRanker.filenameRole("X_Wichtige Informationen Flug A-B.txt")).isEqualTo("info");
        assertThat(TripDocumentRanker.filenameRole("Re_X_Flug A-B.pdf")).isNull();
    }

    @Test
    void normalisesKeys() {
        assertThat(TripDocumentRanker.key("cd 567", 20)).isEqualTo("CD567");
        assertThat(TripDocumentRanker.key("Nile View Hotel", 200)).isEqualTo("NILEVIEWHOTEL");
        assertThat(TripDocumentRanker.key("null", 20)).isNull();
    }
}
