-- Names from macOS often came with decomposed umlauts (NFD) from sync.py, so the same
-- folder showed up twice ("Lörrach" vs "Lörrach") and dedupe missed files. Everything is NFC now.
UPDATE documents SET
    filename    = normalize(filename, NFC),
    category    = normalize(category, NFC),
    subcategory = normalize(subcategory, NFC),
    vault_path  = normalize(vault_path, NFC)
WHERE filename <> normalize(filename, NFC)
   OR category <> normalize(category, NFC)
   OR subcategory <> normalize(subcategory, NFC)
   OR vault_path <> normalize(vault_path, NFC);
