package de.baier.familyadmin.sport;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SportActivityTrackRepository extends JpaRepository<SportActivityTrack, UUID> {
    List<SportActivityTrack> findByUserId(UUID userId);

    List<SportActivityTrack> findByRouteId(UUID routeId);

    long countByUserId(UUID userId);
}
