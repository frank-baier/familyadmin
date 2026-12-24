package de.baier.familyadmin.documents;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DocumentRelocationRepository extends JpaRepository<DocumentRelocation, UUID> {

    List<DocumentRelocation> findByOwnerIdAndStatusInOrderByCreatedAt(UUID ownerId,
                                                                        Collection<DocumentRelocation.Status> status);

    Optional<DocumentRelocation> findFirstByDocumentIdAndStatusIn(UUID documentId,
                                                                  Collection<DocumentRelocation.Status> status);
}
