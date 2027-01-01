package de.baier.familyadmin.travel;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class FlightNumberPatternTest {

    @Test
    void acceptsIataAndIcaoFlightNumbersButNoBookingCodes() {
        for (String ok : new String[]{"PC940", "MS774", "SM2910", "U21234", "EZS1268", "LH1234A"}) {
            assertThat(TripAutoLinkerService.FLIGHT_NUMBER_PATTERN.matcher(ok).matches()).as(ok).isTrue();
        }
        for (String no : new String[]{"3XQ7KP", "QW5RTZ", "MNBV4C2", "12345"}) {
            assertThat(TripAutoLinkerService.FLIGHT_NUMBER_PATTERN.matcher(no).matches()).as(no).isFalse();
        }
    }
}
