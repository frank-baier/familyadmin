package de.baier.familyadmin.documents;

import de.baier.familyadmin.documents.DocumentRelocationService.*;
import de.baier.familyadmin.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * Moving/renaming archive documents so iCloud follows. The page asks for a move; the Mac
 * script ({@code ~/familyadmin-sync/inbox.py}, X-API-Key) fetches the jobs and reports back.
 */
@RestController
@RequestMapping("/api/documents")
@RequiredArgsConstructor
public class DocumentRelocationController {

    private final DocumentRelocationService service;

    public record DoneRequest(String finalPath) {}

    public record FailedRequest(String error) {}

    @PostMapping("/{id}/relocate")
    public RelocationResponse relocate(@PathVariable UUID id, @RequestBody RelocateRequest req,
                                       @AuthenticationPrincipal User user) {
        return service.request(user.getId(), id, req);
    }

    @DeleteMapping("/{id}/relocate")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@PathVariable UUID id, @AuthenticationPrincipal User user) {
        service.cancel(user.getId(), id);
    }

    /** Open (pending or failed) moves of the current user. */
    @GetMapping("/relocations")
    public List<RelocationResponse> open(@AuthenticationPrincipal User user) {
        return service.open(user.getId());
    }

    // ── Mac script ──────────────────────────────────────────────────────────

    @GetMapping("/relocations/jobs")
    public List<RelocationJob> jobs(@AuthenticationPrincipal User user) {
        return service.jobs(user.getId());
    }

    @PostMapping("/relocations/{id}/done")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void done(@PathVariable UUID id, @RequestBody DoneRequest req, @AuthenticationPrincipal User user) {
        service.done(user.getId(), id, req.finalPath());
    }

    @PostMapping("/relocations/{id}/failed")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void failed(@PathVariable UUID id, @RequestBody(required = false) FailedRequest req,
                       @AuthenticationPrincipal User user) {
        service.failed(user.getId(), id, req != null ? req.error() : null);
    }
}
