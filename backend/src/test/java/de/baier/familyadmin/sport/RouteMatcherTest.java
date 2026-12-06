package de.baier.familyadmin.sport;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;

class RouteMatcherTest {

    private static final double LAT0 = 47.56, LNG0 = 7.62; // somewhere near Basel

    /** A rectangular-ish loop of about w×h metres, sampled every ~step metres, with GPS noise. */
    private static List<double[]> loop(double w, double h, double step, double noise, long seed, boolean reverse, double offsetM) {
        Random r = new Random(seed);
        double mLat = 111_320, mLng = 111_320 * Math.cos(Math.toRadians(LAT0));
        double[][] corners = {{0, 0}, {w, 0}, {w, h}, {0, h}, {0, 0}};
        List<double[]> pts = new ArrayList<>();
        for (int c = 0; c < 4; c++) {
            double[] a = corners[c], b = corners[c + 1];
            double len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            for (double d = 0; d < len; d += step) {
                double x = a[0] + (b[0] - a[0]) * d / len + offsetM + r.nextGaussian() * noise;
                double y = a[1] + (b[1] - a[1]) * d / len + r.nextGaussian() * noise;
                // a wiggle so the "road" is not a perfect straight line
                y += 30 * Math.sin(x / 300.0);
                pts.add(new double[]{LAT0 + y / mLat, LNG0 + x / mLng});
            }
        }
        pts.add(pts.get(0).clone());
        if (reverse) Collections.reverse(pts);
        return pts;
    }

    private static RouteMatcher.Shape shape(List<double[]> pts) {
        // round-trip through the polyline encoding, exactly like stored tracks
        return RouteMatcher.shape(Polyline.decode(Polyline.encode(pts)));
    }

    @Test
    void sameLoopWithDifferentSamplingAndNoiseMatches() {
        var a = shape(loop(4000, 2500, 8, 5, 1, false, 0));
        var b = shape(loop(4000, 2500, 25, 12, 2, false, 0));
        assertThat(b.length()).isGreaterThan(12_500.0); // ~13 km course; GPS noise only adds length
        assertThat(RouteMatcher.sameRoute(a, b)).isTrue();
        assertThat(RouteMatcher.sameRoute(b, a)).isTrue();
    }

    @Test
    void reversedLoopIsADifferentRoute() {
        var a = shape(loop(4000, 2500, 10, 5, 1, false, 0));
        var b = shape(loop(4000, 2500, 10, 5, 3, true, 0));
        assertThat(RouteMatcher.coverage(a, b)).isGreaterThan(0.9);
        assertThat(RouteMatcher.sameRoute(a, b)).isFalse();
    }

    @Test
    void muchShorterOrParallelRouteDoesNotMatch() {
        var big = shape(loop(4000, 2500, 10, 5, 1, false, 0));
        var small = shape(loop(3000, 2500, 10, 5, 4, false, 0));      // 2 km shorter
        var parallel = shape(loop(4000, 2500, 10, 5, 5, false, 250)); // same shape 250 m east
        assertThat(RouteMatcher.sameRoute(big, small)).isFalse();
        assertThat(RouteMatcher.sameRoute(big, parallel)).isFalse();
    }

    @Test
    void clusteringGroupsRepeatedRidesAndKeepsOneOffsAlone() {
        List<RouteMatcher.Candidate> cands = new ArrayList<>();
        Instant t = Instant.parse("2025-04-01T08:00:00Z");
        UUID[] home = new UUID[4];
        for (int i = 0; i < 4; i++) {
            home[i] = UUID.randomUUID();
            cands.add(new RouteMatcher.Candidate(home[i], "RIDE", t.plusSeconds(86400L * 7 * i),
                    shape(loop(4000, 2500, 10 + i * 5, 6, 10 + i, false, 0)), null, false));
        }
        UUID oneOff = UUID.randomUUID();
        cands.add(new RouteMatcher.Candidate(oneOff, "RIDE", t.plusSeconds(3600),
                shape(loop(9000, 6000, 15, 6, 99, false, 0)), null, false));
        UUID run = UUID.randomUUID(); // same course but running: other category
        cands.add(new RouteMatcher.Candidate(run, "RUN", t.plusSeconds(7200),
                shape(loop(4000, 2500, 10, 6, 77, false, 0)), null, false));
        UUID manual = UUID.randomUUID(); // user removed it from the route before
        cands.add(new RouteMatcher.Candidate(manual, "RIDE", t.plusSeconds(9000), null, null, true));

        var result = RouteMatcher.cluster(cands, List.of());

        assertThat(result.newRoutes()).hasSize(1);
        assertThat(result.newRoutes().get(0)).containsExactly(home);
        assertThat(result.assignToExisting()).isEmpty();

        // A later ride on the same loop goes to the existing route
        UUID routeId = UUID.randomUUID();
        UUID later = UUID.randomUUID();
        var again = RouteMatcher.cluster(
                List.of(new RouteMatcher.Candidate(later, "RIDE", t.plusSeconds(86400L * 60),
                        shape(loop(4000, 2500, 12, 6, 42, false, 0)), null, false)),
                List.of(new RouteMatcher.RouteRef(routeId, "RIDE", shape(loop(4000, 2500, 10, 6, 10, false, 0)))));
        assertThat(again.assignToExisting()).containsEntry(later, routeId);
    }

    @Test
    void stemIgnoresFolderAndCompressionSuffix() {
        assertThat(SportRouteService.stem("export_42/activities/1234567.fit.gz")).isEqualTo("1234567");
        assertThat(SportRouteService.stem("activities/1234567.gpx")).isEqualTo("1234567");
    }
}
