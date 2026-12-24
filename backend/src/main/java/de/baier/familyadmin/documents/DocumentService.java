package de.baier.familyadmin.documents;

import de.baier.familyadmin.user.User;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
@Slf4j
public class DocumentService {

    private final DocumentRepository documentRepository;
    private final DocumentIndexingService documentIndexingService;

    public Document store(MultipartFile file, User uploadedBy, DocumentSource source,
                          String emailSubject, String category, String subcategory, Integer year) throws IOException {
        String filename = StringUtils.hasText(file.getOriginalFilename())
                ? DocumentKey.nfc(file.getOriginalFilename()) : "document";
        category = DocumentKey.nfc(category);
        subcategory = DocumentKey.nfc(subcategory);
        String contentType = StringUtils.hasText(file.getContentType())
                ? file.getContentType() : "application/octet-stream";

        Document doc = Document.builder()
                .filename(filename)
                .contentType(contentType)
                .fileSize(file.getSize())
                .data(file.getBytes())
                .uploadedBy(uploadedBy)
                .source(source)
                .emailSubject(emailSubject)
                .category(category)
                .subcategory(subcategory)
                .year(year)
                .build();
        Document saved = documentRepository.save(doc);
        scheduleIndexing(saved);
        return saved;
    }

    public Document storeBytes(byte[] bytes, String filename, String contentType,
                               User uploadedBy, String emailSubject) {
        String ct = StringUtils.hasText(contentType) ? contentType : "application/octet-stream";
        String fn = StringUtils.hasText(filename) ? filename : "attachment";

        Document doc = Document.builder()
                .filename(fn)
                .contentType(ct)
                .fileSize(bytes.length)
                .data(bytes)
                .uploadedBy(uploadedBy)
                .source(DocumentSource.EMAIL)
                .emailSubject(emailSubject)
                .build();
        Document saved = documentRepository.save(doc);
        scheduleIndexing(saved);
        return saved;
    }

    /** A document filed via the Scan-Eingang, with its folder metadata and AI description. */
    public Document storeArchived(byte[] bytes, String filename, String contentType, User owner,
                                  DocumentSource source, String emailSubject,
                                  String category, String subcategory, Integer year, String aiSummary) {
        Document doc = Document.builder()
                .filename(filename)
                .contentType(StringUtils.hasText(contentType) ? contentType : "application/octet-stream")
                .fileSize(bytes.length)
                .data(bytes)
                .uploadedBy(owner)
                .source(source)
                .emailSubject(emailSubject)
                .category(category)
                .subcategory(subcategory)
                .year(year)
                .aiSummary(aiSummary)
                .build();
        Document saved = documentRepository.save(doc);
        scheduleIndexing(saved);
        return saved;
    }

    private void scheduleIndexing(Document saved) {
        // Capture non-lazy fields before transaction commits
        UUID docId      = saved.getId();
        byte[] data     = saved.getData();
        String ct       = saved.getContentType();
        String fn       = saved.getFilename();
        String cat      = saved.getCategory();
        String sub      = saved.getSubcategory();
        Integer yr      = saved.getYear();
        UUID uploaderId = saved.getUploadedBy().getId();

        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                documentIndexingService.indexAsync(docId, data, ct, fn, cat, sub, yr, uploaderId);
            }
        });
    }

    @Transactional(readOnly = true)
    public byte[] getDocumentData(Document doc) {
        return doc.getData();
    }

    public void delete(Document doc) {
        documentRepository.delete(doc);
    }

    @Transactional(readOnly = true)
    public int countUnindexed() {
        return documentRepository.findUnindexedIds().size();
    }

    @Async
    public void reindexAllUnindexedAsync() {
        List<UUID> ids = documentRepository.findUnindexedIds();
        log.info("OCR re-index: starting for {} documents", ids.size());
        for (UUID id : ids) {
            documentRepository.findById(id).ifPresent(doc -> {
                UUID uploaderId = doc.getUploadedBy() != null ? doc.getUploadedBy().getId() : null;
                documentIndexingService.doIndex(doc.getId(), doc.getData(), doc.getContentType(),
                        doc.getFilename(), doc.getCategory(), doc.getSubcategory(), doc.getYear(), uploaderId);
            });
        }
        log.info("OCR re-index: complete");
    }
}
