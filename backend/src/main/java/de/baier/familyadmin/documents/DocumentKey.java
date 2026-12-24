package de.baier.familyadmin.documents;

import java.text.Normalizer;
import java.util.Objects;
import java.util.UUID;

/** The fields that tie an archive document to a file in iCloud "Dokumente". */
public record DocumentKey(UUID id, String filename, String category, String subcategory, Integer year,
                          String vaultPath) {

    /** Same filename and folder metadata as the path would give (sync.py rules). */
    boolean matches(ScanArchiveService.VaultPath vp) {
        return metaKey().equals(metaKey(vp));
    }

    static String metaKey(String filename, String category, String subcategory, Integer year) {
        return nfc(filename + "\u0000" + category + "\u0000" + subcategory + "\u0000" + year);
    }

    /** macOS often hands out decomposed umlauts (NFD); compare in NFC. */
    static String nfc(String s) {
        return s == null ? null : Normalizer.normalize(s, Normalizer.Form.NFC);
    }

    String metaKey() {
        return metaKey(filename, category, subcategory, year);
    }

    static String metaKey(ScanArchiveService.VaultPath vp) {
        return metaKey(vp.filename(), vp.category(), vp.subcategory(), vp.year());
    }
}
