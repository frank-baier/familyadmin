package de.baier.familyadmin.sport;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

/** Request/response types of the route recognition API. */
public final class SportRouteDtos {

    private SportRouteDtos() {}

    /** One GPS track extracted in the browser from the Strava export. */
    public record TrackUpload(@NotBlank @Size(max = 255) String fileName, Instant startTime,
                              @NotBlank @Size(max = 200_000) String polyline) {}

    public record TrackBatch(@NotNull @Size(max = 100) List<@Valid TrackUpload> tracks) {}

    public record TrackBatchResult(int saved, int unmatched, List<String> unmatchedFiles) {}

    /** Activities still lacking a track — the browser only extracts these files. */
    public record TrackStatus(int activities, int withTrack, int routes, List<String> missingFiles) {}

    public record DetectResult(int routes, int newRoutes, int assigned, int tracks) {}

    public record RenameRequest(@Size(max = 200) String name) {}

    public record RouteSummary(UUID id, String name, String defaultName, String category, boolean loop,
                               int count, double distanceKm, double elevationM,
                               Integer bestSeconds, LocalDate bestDate, Integer latestSeconds, LocalDate lastDate,
                               Integer medianSeconds, String thumbnail) {}

    public record Effort(UUID activityId, String name, LocalDateTime start, Integer movingSeconds, Integer elapsedSeconds,
                         double distanceKm, double elevationM, Double avgKmh, Double avgHr, Double avgWatts,
                         Integer rank, Integer gapToBestSeconds, Double metersPerBeat) {}

    public record YearMedian(int year, int count, int medianSeconds, Double metersPerBeat) {}

    public record RouteDetail(RouteSummary summary, String polyline, List<Effort> efforts, List<YearMedian> years,
                              List<SportStatsResponse.Insight> insights) {}
}
