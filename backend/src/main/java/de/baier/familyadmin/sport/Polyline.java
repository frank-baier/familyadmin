package de.baier.familyadmin.sport;

import java.util.ArrayList;
import java.util.List;

/** Google encoded polyline (precision 5) and small geometry helpers. Points are {lat, lng}. */
public final class Polyline {

    private Polyline() {}

    public static List<double[]> decode(String encoded) {
        List<double[]> pts = new ArrayList<>();
        int index = 0, lat = 0, lng = 0;
        while (index < encoded.length()) {
            int[] r = next(encoded, index);
            lat += r[0];
            r = next(encoded, index = r[1]);
            lng += r[0];
            index = r[1];
            pts.add(new double[]{lat / 1e5, lng / 1e5});
        }
        return pts;
    }

    private static int[] next(String s, int index) {
        int result = 0, shift = 0, b;
        do {
            if (index >= s.length()) throw new IllegalArgumentException("Ungültige Polyline");
            b = s.charAt(index++) - 63;
            result |= (b & 0x1f) << shift;
            shift += 5;
        } while (b >= 0x20);
        return new int[]{(result & 1) != 0 ? ~(result >> 1) : (result >> 1), index};
    }

    public static String encode(List<double[]> pts) {
        StringBuilder sb = new StringBuilder();
        long pLat = 0, pLng = 0;
        for (double[] p : pts) {
            long lat = Math.round(p[0] * 1e5), lng = Math.round(p[1] * 1e5);
            put(sb, lat - pLat);
            put(sb, lng - pLng);
            pLat = lat;
            pLng = lng;
        }
        return sb.toString();
    }

    private static void put(StringBuilder sb, long v) {
        v = v < 0 ? ~(v << 1) : v << 1;
        while (v >= 0x20) {
            sb.append((char) ((0x20 | (v & 0x1f)) + 63));
            v >>= 5;
        }
        sb.append((char) (v + 63));
    }

    /** Haversine distance in metres. */
    public static double distance(double lat1, double lng1, double lat2, double lng2) {
        double r = 6_371_000;
        double dLat = Math.toRadians(lat2 - lat1), dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    public static double length(List<double[]> pts) {
        double sum = 0;
        for (int i = 1; i < pts.size(); i++) sum += distance(pts.get(i - 1)[0], pts.get(i - 1)[1], pts.get(i)[0], pts.get(i)[1]);
        return sum;
    }

    /** Keeps roughly every n-th point (plus the last) — for small thumbnails. */
    public static List<double[]> thin(List<double[]> pts, int maxPoints) {
        if (pts.size() <= maxPoints) return pts;
        List<double[]> out = new ArrayList<>();
        double step = (pts.size() - 1) / (double) (maxPoints - 1);
        for (int i = 0; i < maxPoints; i++) out.add(pts.get((int) Math.round(i * step)));
        return out;
    }
}
