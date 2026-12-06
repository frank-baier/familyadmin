package de.baier.familyadmin.sport;

import java.time.Instant;
import java.util.*;

/**
 * Decides whether two GPS tracks follow the same route, and groups tracks into routes.
 *
 * Two tracks are the same route when
 * - they belong to the same sport category,
 * - their lengths differ by at most 35 % (coarse pre-filter only: GPS noise inflates measured length),
 * - they start within 500 m and end within 500 m of each other,
 * - at least 85 % of each track lies within 75 m of the other (both directions, so a short ride
 *   that is only part of a long one does not count), and
 * - they are ridden in the same direction (a loop ridden the other way round is a different route).
 *
 * Tracks are resampled to a point every 40 m first, so GPS sampling rate does not matter.
 * Pure logic — no database — so it is unit-testable.
 */
public final class RouteMatcher {

    static final double RESAMPLE_M = 40;
    static final double NEAR_M = 75;
    static final double START_END_M = 500;
    static final double LENGTH_TOLERANCE = 0.35;
    static final double MIN_COVERAGE = 0.85;

    private static final double M_PER_DEG_LAT = 111_320;

    private RouteMatcher() {}

    /** A resampled track with a spatial grid index for fast nearest-point lookups. */
    public static final class Shape {
        final double[] lat;
        final double[] lng;
        final double length;
        private final double cellLat;
        private final double cellLng;
        private final Map<Long, List<Integer>> grid = new HashMap<>();

        Shape(double[] lat, double[] lng, double length) {
            this.lat = lat;
            this.lng = lng;
            this.length = length;
            double cos = Math.max(0.2, Math.cos(Math.toRadians(lat[0])));
            this.cellLat = NEAR_M / M_PER_DEG_LAT;
            this.cellLng = NEAR_M / (M_PER_DEG_LAT * cos);
            for (int i = 0; i < lat.length; i++) {
                grid.computeIfAbsent(key((long) Math.floor(lat[i] / cellLat), (long) Math.floor(lng[i] / cellLng)),
                        k -> new ArrayList<>()).add(i);
            }
        }

        public int size() { return lat.length; }
        public double length() { return length; }

        private static long key(long a, long b) { return (a << 32) ^ (b & 0xffffffffL); }

        /** Index of the nearest point within NEAR_M, or -1. */
        int nearest(double la, double ln) {
            long ca = (long) Math.floor(la / cellLat), cb = (long) Math.floor(ln / cellLng);
            int best = -1;
            double bestD = NEAR_M;
            for (long i = ca - 1; i <= ca + 1; i++) {
                for (long j = cb - 1; j <= cb + 1; j++) {
                    List<Integer> cell = grid.get(key(i, j));
                    if (cell == null) continue;
                    for (int idx : cell) {
                        double d = approxDistance(la, ln, lat[idx], lng[idx]);
                        if (d <= bestD) { bestD = d; best = idx; }
                    }
                }
            }
            return best;
        }
    }

    /** Builds a shape from raw {lat, lng} points, resampled every 40 m. Null if too short to compare. */
    public static Shape shape(List<double[]> points) {
        if (points.size() < 2) return null;
        List<double[]> out = new ArrayList<>();
        out.add(points.get(0));
        double carry = 0, total = 0;
        for (int i = 1; i < points.size(); i++) {
            double[] a = points.get(i - 1), b = points.get(i);
            double seg = Polyline.distance(a[0], a[1], b[0], b[1]);
            total += seg;
            double pos = RESAMPLE_M - carry;
            while (pos <= seg) {
                double t = pos / seg;
                out.add(new double[]{a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t});
                pos += RESAMPLE_M;
            }
            carry = seg - (pos - RESAMPLE_M);
        }
        double[] last = points.get(points.size() - 1);
        out.add(last);
        if (total < 500) return null;
        double[] lat = new double[out.size()], lng = new double[out.size()];
        for (int i = 0; i < out.size(); i++) { lat[i] = out.get(i)[0]; lng[i] = out.get(i)[1]; }
        return new Shape(lat, lng, total);
    }

    public static boolean sameRoute(Shape a, Shape b) {
        if (a == null || b == null) return false;
        double maxLen = Math.max(a.length, b.length);
        if (Math.abs(a.length - b.length) > LENGTH_TOLERANCE * maxLen) return false;
        if (approxDistance(a.lat[0], a.lng[0], b.lat[0], b.lng[0]) > START_END_M) return false;
        int la = a.size() - 1, lb = b.size() - 1;
        if (approxDistance(a.lat[la], a.lng[la], b.lat[lb], b.lng[lb]) > START_END_M) return false;
        return coverage(a, b) >= MIN_COVERAGE && coverage(b, a) >= MIN_COVERAGE && sameDirection(a, b);
    }

    /** Share of b's points that lie within NEAR_M of a. */
    static double coverage(Shape a, Shape b) {
        int hits = 0;
        for (int i = 0; i < b.size(); i++) if (a.nearest(b.lat[i], b.lng[i]) >= 0) hits++;
        return hits / (double) b.size();
    }

    /** Walks b and checks that its nearest points on a mostly move forward (wrap-around allowed for loops). */
    static boolean sameDirection(Shape a, Shape b) {
        int n = a.size(), forward = 0, backward = 0, prev = -1;
        for (int i = 0; i < b.size(); i += 3) {
            int idx = a.nearest(b.lat[i], b.lng[i]);
            if (idx < 0) continue;
            if (prev >= 0 && idx != prev) {
                int d = idx - prev;
                boolean fwd = (d > 0 && d < n / 2) || d < -n / 2;
                if (fwd) forward++; else backward++;
            }
            prev = idx;
        }
        return forward >= 2 * backward;
    }

    static double approxDistance(double lat1, double lng1, double lat2, double lng2) {
        double x = (lng2 - lng1) * Math.cos(Math.toRadians((lat1 + lat2) / 2)) * M_PER_DEG_LAT;
        double y = (lat2 - lat1) * M_PER_DEG_LAT;
        return Math.sqrt(x * x + y * y);
    }

    // ---- clustering -----------------------------------------------------------------------------------------

    /** routeId != null: already on a route. manual: the user took it off a route — never re-assign. */
    public record Candidate(UUID activityId, String category, Instant start, Shape shape, UUID routeId, boolean manual) {}

    public record RouteRef(UUID routeId, String category, Shape shape) {}

    /** newRoutes: each list is one new route, the first element is its reference activity. */
    public record Result(Map<UUID, UUID> assignToExisting, List<List<UUID>> newRoutes) {}

    public static Result cluster(List<Candidate> candidates, List<RouteRef> existing) {
        Map<UUID, UUID> assign = new LinkedHashMap<>();
        List<List<UUID>> newRoutes = new ArrayList<>();
        List<Shape> newShapes = new ArrayList<>();
        List<String> newCats = new ArrayList<>();
        List<Candidate> singles = new ArrayList<>();

        List<Candidate> open = candidates.stream()
                .filter(c -> c.routeId() == null && !c.manual() && c.shape() != null)
                .sorted(Comparator.comparing(Candidate::start))
                .toList();

        outer:
        for (Candidate c : open) {
            for (RouteRef r : existing) {
                if (r.category().equals(c.category()) && sameRoute(r.shape(), c.shape())) {
                    assign.put(c.activityId(), r.routeId());
                    continue outer;
                }
            }
            for (int i = 0; i < newRoutes.size(); i++) {
                if (newCats.get(i).equals(c.category()) && sameRoute(newShapes.get(i), c.shape())) {
                    newRoutes.get(i).add(c.activityId());
                    continue outer;
                }
            }
            for (Iterator<Candidate> it = singles.iterator(); it.hasNext(); ) {
                Candidate s = it.next();
                if (s.category().equals(c.category()) && sameRoute(s.shape(), c.shape())) {
                    it.remove();
                    newRoutes.add(new ArrayList<>(List.of(s.activityId(), c.activityId())));
                    newShapes.add(s.shape());
                    newCats.add(s.category());
                    continue outer;
                }
            }
            singles.add(c);
        }
        return new Result(assign, newRoutes);
    }
}
