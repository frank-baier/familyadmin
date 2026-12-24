-- iCloud → archive: the Mac reports files moved/renamed/deleted in iCloud "Dokumente".
-- A document whose file disappeared is only flagged; the user decides in the app.
ALTER TABLE documents ADD COLUMN icloud_missing_at TIMESTAMPTZ;
CREATE INDEX idx_documents_vault_path ON documents (vault_path) WHERE vault_path IS NOT NULL;
