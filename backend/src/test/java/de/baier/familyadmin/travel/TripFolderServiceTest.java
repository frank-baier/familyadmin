package de.baier.familyadmin.travel;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class TripFolderServiceTest {

    @Test
    void readsDateRangesFromTripFolderNames() {
        assertThat(TripFolderService.folderDates("01_Türkei_Ägypten_23.01-07.02.", 2027)).hasValueSatisfying(r -> {
            assertThat(r[0]).isEqualTo(LocalDate.of(2027, 1, 23));
            assertThat(r[1]).isEqualTo(LocalDate.of(2027, 2, 7));
        });
        assertThat(TripFolderService.folderDates("02_Volker JGA Belgrad 25.09.-28.09.", 2026)).hasValueSatisfying(r -> {
            assertThat(r[0]).isEqualTo(LocalDate.of(2026, 9, 25));
            assertThat(r[1]).isEqualTo(LocalDate.of(2026, 9, 28));
        });
        assertThat(TripFolderService.folderDates("4_Australien_10.08._02.09.2026", 2026)).hasValueSatisfying(r -> {
            assertThat(r[0]).isEqualTo(LocalDate.of(2026, 8, 10));
            assertThat(r[1]).isEqualTo(LocalDate.of(2026, 9, 2));
        });
        assertThat(TripFolderService.folderDates("01_Silvester_28.12-03.01.", 2027)).hasValueSatisfying(r ->
                assertThat(r[0]).isEqualTo(LocalDate.of(2026, 12, 28)));
    }

    @Test
    void ignoresFolderNamesWithoutRange() {
        assertThat(TripFolderService.folderDates("01_Berlin_Mai_2026", 2026)).isEmpty();
        assertThat(TripFolderService.folderDates("5_Sri Lanka", 2025)).isEmpty();
        assertThat(TripFolderService.folderDates("x_31.02-05.03.", 2026)).isEmpty();
    }
}
