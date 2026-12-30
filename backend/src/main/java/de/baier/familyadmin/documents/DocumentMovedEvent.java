package de.baier.familyadmin.documents;

import java.util.UUID;

/**
 * A document's folder changed (moved in the app and done by the Mac, or moved in iCloud).
 * Published inside the transaction that changed it; listeners run after commit.
 */
public record DocumentMovedEvent(UUID documentId) {}
