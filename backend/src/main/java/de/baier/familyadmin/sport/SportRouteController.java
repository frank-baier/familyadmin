package de.baier.familyadmin.sport;

import de.baier.familyadmin.sport.SportRouteDtos.*;
import de.baier.familyadmin.user.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** GPS tracks and recurring routes of the logged-in user. */
@RestController
@RequestMapping("/api/sport")
@RequiredArgsConstructor
public class SportRouteController {

    private final SportRouteService routeService;

    @GetMapping("/tracks/status")
    public ResponseEntity<TrackStatus> trackStatus(@AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(routeService.status(currentUser));
    }

    @PostMapping("/tracks")
    public ResponseEntity<TrackBatchResult> uploadTracks(@Valid @RequestBody TrackBatch batch,
                                                         @AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(routeService.saveTracks(batch, currentUser));
    }

    @PostMapping("/routes/detect")
    public ResponseEntity<DetectResult> detect(@AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(routeService.detect(currentUser));
    }

    @GetMapping("/routes")
    public ResponseEntity<List<RouteSummary>> routes(@AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(routeService.listRoutes(currentUser));
    }

    @GetMapping("/routes/{id}")
    public ResponseEntity<RouteDetail> route(@PathVariable UUID id, @AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(routeService.routeDetail(id, currentUser));
    }

    @PutMapping("/routes/{id}")
    public ResponseEntity<RouteSummary> rename(@PathVariable UUID id, @Valid @RequestBody RenameRequest body,
                                               @AuthenticationPrincipal User currentUser) {
        return ResponseEntity.ok(routeService.rename(id, body.name(), currentUser));
    }

    @DeleteMapping("/routes/{id}/activities/{activityId}")
    public ResponseEntity<Void> removeActivity(@PathVariable UUID id, @PathVariable UUID activityId,
                                               @AuthenticationPrincipal User currentUser) {
        routeService.removeActivity(id, activityId, currentUser);
        return ResponseEntity.noContent().build();
    }
}
