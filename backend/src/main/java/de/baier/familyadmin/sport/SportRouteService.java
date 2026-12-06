package de.baier.familyadmin.sport;

import de.baier.familyadmin.exception.ResourceNotFoundException;
import de.baier.familyadmin.sport.SportRouteDtos.*;
import de.baier.familyadmin.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.time.format.TextStyle;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/** GPS tracks and recognised recurring routes — strictly per user. */
@Service
@RequiredArgsConstructor
public class SportRouteService {

    private static final Duration START_MATCH_TOLERANCE = Duration.ofMinutes(3);

    private final SportActivityRepository activityRepository;
    private final SportActivityTrackRepository trackRepository;
    private final SportRouteRepository routeRepository;

    // ---- tracks ---------------------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public TrackStatus status(User user) {
        List<SportActivity> activities = activityRepository.findByUserIdOrderByStartTimeAsc(user.getId());
        Set<UUID> withTrack = trackRepository.findByUserId(user.getId()).stream()
                .map(SportActivityTrack::getActivityId).collect(Collectors.toSet());
        List<String> missing = activities.stream()
                .filter(a -> !withTrack.contains(a.getId()) && a.getSourceFile() != null)
                .map(SportActivity::getSourceFile).toList();
        return new TrackStatus(activities.size(), withTrack.size(), routeRepository.findByUserId(user.getId()).size(), missing);
    }

    /** Stores simplified tracks. Matched to activities by export file name, else by start time (±3 min). */
    @Transactional
    public TrackBatchResult saveTracks(TrackBatch batch, User user) {
        List<SportActivity> activities = activityRepository.findByUserIdOrderByStartTimeAsc(user.getId());
        Map<String, SportActivity> byFile = new HashMap<>();
        for (SportActivity a : activities) if (a.getSourceFile() != null) byFile.put(stem(a.getSourceFile()), a);
        Map<UUID, SportActivityTrack> existing = trackRepository.findByUserId(user.getId()).stream()
                .collect(Collectors.toMap(SportActivityTrack::getActivityId, Function.identity()));

        int saved = 0;
        List<String> unmatched = new ArrayList<>();
        List<SportActivityTrack> toSave = new ArrayList<>();
        for (TrackUpload t : batch.tracks()) {
            SportActivity a = byFile.get(stem(t.fileName()));
            if (a == null && t.startTime() != null) a = closestByStart(activities, t.startTime());
            List<double[]> pts;
            try {
                pts = Polyline.decode(t.polyline());
            } catch (IllegalArgumentException e) {
                pts = List.of();
            }
            if (a == null || pts.size() < 2 || pts.stream().anyMatch(p -> Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180)) {
                if (unmatched.size() < 20) unmatched.add(t.fileName());
                continue;
            }
            SportActivityTrack track = existing.get(a.getId());
            if (track == null) {
                track = SportActivityTrack.builder().activityId(a.getId()).userId(user.getId()).build();
                existing.put(a.getId(), track);
            } else if (!track.getPolyline().equals(t.polyline()) && !track.isRouteManual()) {
                track.setRouteId(null); // geometry changed: let detection decide again
            }
            double[] first = pts.get(0), last = pts.get(pts.size() - 1);
            track.setPolyline(t.polyline());
            track.setPointCount(pts.size());
            track.setLengthM(Polyline.length(pts));
            track.setStartLat(first[0]);
            track.setStartLng(first[1]);
            track.setEndLat(last[0]);
            track.setEndLng(last[1]);
            toSave.add(track);
            saved++;
        }
        trackRepository.saveAll(toSave);
        return new TrackBatchResult(saved, batch.tracks().size() - saved, unmatched);
    }

    static String stem(String fileName) {
        String s = fileName.replace('\\', '/');
        s = s.substring(s.lastIndexOf('/') + 1).toLowerCase(Locale.ROOT);
        int dot = s.indexOf('.');
        return dot > 0 ? s.substring(0, dot) : s;
    }

    private static SportActivity closestByStart(List<SportActivity> activities, Instant start) {
        SportActivity best = null;
        long bestDiff = START_MATCH_TOLERANCE.toSeconds() + 1;
        for (SportActivity a : activities) {
            long diff = Math.abs(Duration.between(a.getStartTime(), start).toSeconds());
            if (diff < bestDiff) { bestDiff = diff; best = a; }
        }
        return best;
    }

    // ---- detection ------------------------------------------------------------------------------------------

    @Transactional
    public DetectResult detect(User user) {
        UUID uid = user.getId();
        Map<UUID, SportActivity> activities = activityRepository.findByUserIdOrderByStartTimeAsc(uid).stream()
                .collect(Collectors.toMap(SportActivity::getId, Function.identity()));
        List<SportActivityTrack> tracks = trackRepository.findByUserId(uid);
        Map<UUID, SportActivityTrack> trackByActivity = tracks.stream()
                .collect(Collectors.toMap(SportActivityTrack::getActivityId, Function.identity()));
        List<SportRoute> routes = new ArrayList<>(routeRepository.findByUserId(uid));

        // Repair routes first: members still present? reference still on the route?
        Map<UUID, List<SportActivityTrack>> members = tracks.stream().filter(t -> t.getRouteId() != null)
                .collect(Collectors.groupingBy(SportActivityTrack::getRouteId));
        for (Iterator<SportRoute> it = routes.iterator(); it.hasNext(); ) {
            SportRoute r = it.next();
            List<SportActivityTrack> m = members.getOrDefault(r.getId(), List.of());
            if (m.isEmpty()) {
                routeRepository.delete(r);
                it.remove();
            } else if (m.stream().noneMatch(t -> t.getActivityId().equals(r.getReferenceActivityId()))) {
                m.stream().min(Comparator.comparing(t -> activities.get(t.getActivityId()).getStartTime()))
                        .ifPresent(t -> r.setReferenceActivityId(t.getActivityId()));
            }
        }

        Map<UUID, RouteMatcher.Shape> shapes = new HashMap<>();
        Function<UUID, RouteMatcher.Shape> shapeOf = activityId -> shapes.computeIfAbsent(activityId, id -> {
            SportActivityTrack t = trackByActivity.get(id);
            return t == null ? null : RouteMatcher.shape(Polyline.decode(t.getPolyline()));
        });

        List<RouteMatcher.RouteRef> refs = routes.stream()
                .map(r -> new RouteMatcher.RouteRef(r.getId(), r.getCategory(), shapeOf.apply(r.getReferenceActivityId())))
                .filter(r -> r.shape() != null).toList();
        List<RouteMatcher.Candidate> candidates = tracks.stream()
                .filter(t -> activities.containsKey(t.getActivityId()))
                .map(t -> {
                    SportActivity a = activities.get(t.getActivityId());
                    boolean open = t.getRouteId() == null && !t.isRouteManual();
                    return new RouteMatcher.Candidate(a.getId(), a.category().name(), a.getStartTime(),
                            open ? shapeOf.apply(a.getId()) : null, t.getRouteId(), t.isRouteManual());
                }).toList();

        RouteMatcher.Result result = RouteMatcher.cluster(candidates, refs);

        int assigned = 0;
        for (var e : result.assignToExisting().entrySet()) {
            trackByActivity.get(e.getKey()).setRouteId(e.getValue());
            assigned++;
        }
        for (List<UUID> group : result.newRoutes()) {
            SportActivity ref = activities.get(group.get(0));
            SportRoute route = routeRepository.save(SportRoute.builder().userId(uid)
                    .category(ref.category().name()).referenceActivityId(ref.getId()).build());
            routes.add(route);
            for (UUID id : group) {
                trackByActivity.get(id).setRouteId(route.getId());
                assigned++;
            }
        }
        trackRepository.saveAll(tracks);
        routeRepository.saveAll(routes);
        return new DetectResult(routes.size(), result.newRoutes().size(), assigned, tracks.size());
    }

    // ---- reading & editing ----------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public List<RouteSummary> listRoutes(User user) {
        Map<UUID, SportActivity> activities = activityRepository.findByUserIdOrderByStartTimeAsc(user.getId()).stream()
                .collect(Collectors.toMap(SportActivity::getId, Function.identity()));
        List<SportActivityTrack> tracks = trackRepository.findByUserId(user.getId());
        Map<UUID, SportActivityTrack> trackByActivity = tracks.stream()
                .collect(Collectors.toMap(SportActivityTrack::getActivityId, Function.identity()));
        Map<UUID, List<SportActivity>> members = tracks.stream()
                .filter(t -> t.getRouteId() != null && activities.containsKey(t.getActivityId()))
                .collect(Collectors.groupingBy(SportActivityTrack::getRouteId,
                        Collectors.mapping(t -> activities.get(t.getActivityId()), Collectors.toList())));
        return routeRepository.findByUserId(user.getId()).stream()
                .filter(r -> members.containsKey(r.getId()))
                .map(r -> summary(r, members.get(r.getId()), trackByActivity.get(r.getReferenceActivityId())))
                .sorted(Comparator.comparingInt(RouteSummary::count).reversed()
                        .thenComparing(RouteSummary::lastDate, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    @Transactional(readOnly = true)
    public RouteDetail routeDetail(UUID routeId, User user) {
        SportRoute route = routeRepository.findByIdAndUserId(routeId, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Strecke nicht gefunden"));
        List<SportActivityTrack> tracks = trackRepository.findByRouteId(routeId);
        Map<UUID, SportActivity> activities = activityRepository.findAllById(
                        tracks.stream().map(SportActivityTrack::getActivityId).toList()).stream()
                .filter(a -> a.getUserId().equals(user.getId()))
                .collect(Collectors.toMap(SportActivity::getId, Function.identity()));
        List<SportActivity> rides = new ArrayList<>(activities.values());
        SportActivityTrack refTrack = tracks.stream()
                .filter(t -> t.getActivityId().equals(route.getReferenceActivityId())).findFirst()
                .orElse(tracks.isEmpty() ? null : tracks.get(0));

        RouteSummary summary = summary(route, rides, refTrack);
        List<Effort> efforts = efforts(rides);
        return new RouteDetail(summary, refTrack != null ? refTrack.getPolyline() : null, efforts, years(rides),
                insights(summary, efforts));
    }

    @Transactional
    public RouteSummary rename(UUID routeId, String name, User user) {
        SportRoute route = routeRepository.findByIdAndUserId(routeId, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Strecke nicht gefunden"));
        route.setName(name == null || name.isBlank() ? null : name.trim());
        routeRepository.save(route);
        return routeDetail(routeId, user).summary();
    }

    /** Takes one activity off a route for good (detection will not put it back). */
    @Transactional
    public void removeActivity(UUID routeId, UUID activityId, User user) {
        SportRoute route = routeRepository.findByIdAndUserId(routeId, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Strecke nicht gefunden"));
        SportActivityTrack track = trackRepository.findById(activityId)
                .filter(t -> t.getUserId().equals(user.getId()) && route.getId().equals(t.getRouteId()))
                .orElseThrow(() -> new ResourceNotFoundException("Aktivität gehört nicht zu dieser Strecke"));
        track.setRouteId(null);
        track.setRouteManual(true);
        trackRepository.save(track);

        List<SportActivityTrack> rest = trackRepository.findByRouteId(routeId).stream()
                .filter(t -> !t.getActivityId().equals(activityId)).toList();
        if (rest.size() < 2) {
            rest.forEach(t -> t.setRouteId(null));
            trackRepository.saveAll(rest);
            routeRepository.delete(route);
        } else if (activityId.equals(route.getReferenceActivityId())) {
            route.setReferenceActivityId(rest.get(0).getActivityId());
            routeRepository.save(route);
        }
    }

    // ---- computations ---------------------------------------------------------------------------------------

    private static int time(SportActivity a) {
        return a.durationSeconds();
    }

    private RouteSummary summary(SportRoute r, List<SportActivity> rides, SportActivityTrack ref) {
        List<SportActivity> timed = rides.stream().filter(a -> time(a) > 0).toList();
        SportActivity best = timed.stream().min(Comparator.comparingInt(SportRouteService::time)).orElse(null);
        SportActivity latest = rides.stream().max(Comparator.comparing(SportActivity::getStartTime)).orElse(null);
        double km = median(rides.stream().filter(a -> a.getDistanceM() != null).map(a -> a.getDistanceM() / 1000).toList());
        double elev = median(rides.stream().filter(a -> a.getElevationGainM() != null).map(SportActivity::getElevationGainM).toList());
        boolean loop = ref != null && Polyline.distance(ref.getStartLat(), ref.getStartLng(), ref.getEndLat(), ref.getEndLng()) < 400;
        String defaultName = (loop ? "Runde " : "Strecke ") + Math.round(km) + " km" + (elev >= 50 ? " · " + Math.round(elev) + " hm" : "");
        String thumb = ref != null ? Polyline.encode(Polyline.thin(Polyline.decode(ref.getPolyline()), 80)) : null;
        return new RouteSummary(r.getId(), r.getName() != null ? r.getName() : defaultName, defaultName, r.getCategory(), loop,
                rides.size(), Math.round(km * 10) / 10.0, Math.round(elev),
                best != null ? time(best) : null, best != null ? localDate(best) : null,
                latest != null && time(latest) > 0 ? time(latest) : null, latest != null ? localDate(latest) : null,
                timed.isEmpty() ? null : (int) Math.round(median(timed.stream().map(a -> (double) time(a)).toList())),
                thumb);
    }

    private List<Effort> efforts(List<SportActivity> rides) {
        List<SportActivity> byTime = rides.stream().filter(a -> time(a) > 0).sorted(Comparator.comparingInt(SportRouteService::time)).toList();
        Integer best = byTime.isEmpty() ? null : time(byTime.get(0));
        Map<UUID, Integer> rank = new HashMap<>();
        for (int i = 0; i < byTime.size(); i++) rank.put(byTime.get(i).getId(), i + 1);
        return rides.stream().sorted(Comparator.comparing(SportActivity::getStartTime).reversed()).map(a -> {
            Double kmh = a.getAvgSpeedMps() != null ? Math.round(a.getAvgSpeedMps() * 36) / 10.0 : null;
            return new Effort(a.getId(), a.getName(), LocalDateTime.ofInstant(a.getStartTime(), SportStatsService.ZONE),
                    a.getMovingSeconds(), a.getElapsedSeconds(),
                    a.getDistanceM() != null ? Math.round(a.getDistanceM() / 100) / 10.0 : 0,
                    a.getElevationGainM() != null ? Math.round(a.getElevationGainM()) : 0,
                    kmh, a.getAvgHeartRate(), a.getAvgWatts(),
                    rank.get(a.getId()), rank.containsKey(a.getId()) && best != null ? time(a) - best : null,
                    metersPerBeat(a));
        }).toList();
    }

    /** Metres covered per heartbeat — on the same route a clean fitness signal (terrain is identical). */
    static Double metersPerBeat(SportActivity a) {
        if (a.getAvgHeartRate() == null || a.getAvgHeartRate() < 60 || a.getAvgSpeedMps() == null) return null;
        return Math.round(a.getAvgSpeedMps() * 60 / a.getAvgHeartRate() * 100) / 100.0;
    }

    private List<YearMedian> years(List<SportActivity> rides) {
        Map<Integer, List<SportActivity>> byYear = rides.stream().filter(a -> time(a) > 0)
                .collect(Collectors.groupingBy(a -> localDate(a).getYear(), TreeMap::new, Collectors.toList()));
        return byYear.entrySet().stream().map(e -> {
            List<Double> mpb = e.getValue().stream().map(SportRouteService::metersPerBeat).filter(Objects::nonNull).toList();
            return new YearMedian(e.getKey(), e.getValue().size(),
                    (int) Math.round(median(e.getValue().stream().map(a -> (double) time(a)).toList())),
                    mpb.isEmpty() ? null : Math.round(median(mpb) * 100) / 100.0);
        }).toList();
    }

    private List<SportStatsResponse.Insight> insights(RouteSummary s, List<Effort> efforts) {
        List<SportStatsResponse.Insight> out = new ArrayList<>();
        if (s.bestSeconds() != null) {
            out.add(new SportStatsResponse.Insight("POSITIVE", "Bestzeit",
                    hms(s.bestSeconds()) + " am " + germanDate(s.bestDate()) + "."));
        }
        Effort latest = efforts.isEmpty() ? null : efforts.get(0);
        if (latest != null && latest.rank() != null && s.bestSeconds() != null && efforts.size() >= 3) {
            if (latest.rank() == 1) {
                out.add(new SportStatsResponse.Insight("POSITIVE", "Neue Bestzeit!", "Deine letzte Fahrt war die schnellste auf dieser Strecke."));
            } else {
                double pct = latest.gapToBestSeconds() * 100.0 / s.bestSeconds();
                out.add(new SportStatsResponse.Insight("NEUTRAL", "Letzte Fahrt",
                        "Platz " + latest.rank() + " von " + efforts.stream().filter(e -> e.rank() != null).count()
                                + " — " + hms(latest.gapToBestSeconds()) + " (" + String.format(Locale.GERMAN, "%.0f", pct) + " %) hinter der Bestzeit."));
            }
        }
        // Efficiency: last 12 months vs the 12 months before — same route, so terrain does not distort it
        LocalDate now = LocalDate.now(SportStatsService.ZONE);
        List<Double> recent = efforts.stream().filter(e -> e.metersPerBeat() != null && e.start().toLocalDate().isAfter(now.minusYears(1)))
                .map(Effort::metersPerBeat).toList();
        List<Double> before = efforts.stream().filter(e -> e.metersPerBeat() != null
                        && !e.start().toLocalDate().isAfter(now.minusYears(1)) && e.start().toLocalDate().isAfter(now.minusYears(2)))
                .map(Effort::metersPerBeat).toList();
        if (recent.size() >= 2 && before.size() >= 2) {
            double d = (median(recent) - median(before)) / median(before) * 100;
            out.add(new SportStatsResponse.Insight(d >= 0 ? "POSITIVE" : "NEUTRAL", "Effizienz auf dieser Strecke",
                    "Pro Herzschlag kommst du " + String.format(Locale.GERMAN, "%.0f", Math.abs(d)) + " % "
                            + (d >= 0 ? "weiter" : "weniger weit") + " als im Jahr davor"
                            + (d >= 0 ? " — bei gleichem Puls bist du schneller." : ". Müdigkeit, Hitze oder Matsch können das drücken.")));
        }
        if (s.count() >= 10) {
            out.add(new SportStatsResponse.Insight("NEUTRAL", "Stammstrecke", s.count() + " Mal gefahren — eine deiner Hausrunden."));
        }
        return out;
    }

    private static LocalDate localDate(SportActivity a) {
        return LocalDate.ofInstant(a.getStartTime(), SportStatsService.ZONE);
    }

    private static double median(List<Double> values) {
        if (values.isEmpty()) return 0;
        return SportStatsService.percentile(values, 0.5);
    }

    private static String hms(int seconds) {
        int h = seconds / 3600, m = (seconds % 3600) / 60, s = seconds % 60;
        return h > 0 ? String.format("%d:%02d:%02d h", h, m, s) : String.format("%d:%02d min", m, s);
    }

    private static String germanDate(LocalDate d) {
        return d.getDayOfMonth() + ". " + d.getMonth().getDisplayName(TextStyle.FULL, Locale.GERMAN) + " " + d.getYear();
    }
}
