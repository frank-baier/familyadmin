package de.baier.familyadmin.documents;

import de.baier.familyadmin.user.User;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** App uploads → iCloud, polled by the Mac script (inbox.py). */
@RestController
@RequestMapping("/api/documents/icloud-export")
@RequiredArgsConstructor
public class DocumentExportController {

    private final DocumentExportService exportService;

    @GetMapping("/jobs")
    public List<DocumentExportService.ExportJob> jobs(@AuthenticationPrincipal User user) {
        return exportService.jobs(user.getId());
    }

    @PostMapping("/{id}/done")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void done(@PathVariable UUID id, @RequestBody Map<String, String> body, @AuthenticationPrincipal User user) {
        exportService.done(user.getId(), id, body.get("finalPath"));
    }

    @PostMapping("/{id}/failed")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void failed(@PathVariable UUID id, @RequestBody Map<String, String> body, @AuthenticationPrincipal User user) {
        exportService.failed(user.getId(), id, body.get("error"));
    }
}
