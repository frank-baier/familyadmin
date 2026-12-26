-- Uploads made in the app (documents page, travel app) go to iCloud too: the Mac script
-- writes the file as a new file and reports its path. PENDING → DONE / FAILED.
ALTER TABLE documents ADD COLUMN icloud_export VARCHAR(20);
ALTER TABLE documents ADD COLUMN icloud_export_error TEXT;
CREATE INDEX idx_documents_icloud_export ON documents (icloud_export) WHERE icloud_export IN ('PENDING', 'FAILED');
