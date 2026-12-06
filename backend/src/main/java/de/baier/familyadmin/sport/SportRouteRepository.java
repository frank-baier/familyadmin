package de.baier.familyadmin.sport;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SportRouteRepository extends JpaRepository<SportRoute, UUID> {
    List<SportRoute> findByUserId(UUID userId);

    Optional<SportRoute> findByIdAndUserId(UUID id, UUID userId);
}
