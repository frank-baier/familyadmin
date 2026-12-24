package de.baier.familyadmin.documents;

import de.baier.familyadmin.documents.DocumentVaultService.*;
import de.baier.familyadmin.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/**
 * iCloud → archive. The Mac script ({@code ~/familyadmin-sync/inbox.py}, X-API-Key) reports
 * moves/deletions in iCloud "Dokumente" and the full path list; the page shows documents
 * whose file is gone from iCloud.
 */
@RestController
@RequestMapping("/api/documents")
@RequiredArgsConstructor
public class DocumentVaultController {

    private final DocumentVaultService service;

    @PostMapping("/vault/events")
    public EventsResponse events(@RequestBody EventsRequest req, @AuthenticationPrincipal User user) {
        return service.events(user.getId(), req);
    }

    @PostMapping("/vault/index")
    public IndexResponse index(@RequestBody IndexRequest req, @AuthenticationPrincipal User user) {
        return service.index(user.getId(), req);
    }

    @GetMapping("/icloud-missing")
    public List<DocumentResponse> missing(@AuthenticationPrincipal User user) {
        return service.missing(user.getId());
    }

    @PostMapping("/{id}/icloud-missing/keep")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void keep(@PathVariable UUID id, @AuthenticationPrincipal User user) {
        service.keep(user.getId(), id);
    }
}
