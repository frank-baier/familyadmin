-- Moving/renaming an archive document in the app moves the same file in iCloud:
-- the server keeps a job per move, the Mac script (inbox.py) carries it out and reports
-- the final path; only then the document's folder metadata changes.

-- Where the file lies below iCloud "Dokumente" (relative path), when known. The folder
-- metadata (category/subcategory/year) cannot always be turned back into a path.
ALTER TABLE documents ADD COLUMN vault_path VARCHAR(1536);

UPDATE documents d SET vault_path = s.final_path
FROM scan_inbox_items s
WHERE s.document_id = d.id AND s.final_path IS NOT NULL AND s.status = 'DONE';

CREATE TABLE document_relocations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id     UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    owner_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_path       VARCHAR(1536),
    target_folder   VARCHAR(1024) NOT NULL,
    target_filename VARCHAR(255)  NOT NULL,
    status          VARCHAR(20)   NOT NULL DEFAULT 'PENDING',
    final_path      VARCHAR(1536),
    error           TEXT,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- At most one open (pending or failed) move per document.
CREATE UNIQUE INDEX idx_document_relocations_open
    ON document_relocations (document_id) WHERE status IN ('PENDING', 'FAILED');
CREATE INDEX idx_document_relocations_owner_status ON document_relocations (owner_id, status);
