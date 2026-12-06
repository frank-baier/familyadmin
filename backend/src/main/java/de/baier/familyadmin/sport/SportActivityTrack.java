package de.baier.familyadmin.sport;

import jakarta.persistence.*;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.Instant;
import java.util.UUID;

/** Simplified GPS track of one activity (encoded polyline) plus cheap pre-filter features. */
@Entity
@Table(name = "sport_activity_tracks")
@EntityListeners(AuditingEntityListener.class)
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SportActivityTrack {

    @Id
    @Column(name = "activity_id")
    private UUID activityId;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String polyline;

    @Column(name = "point_count", nullable = false)
    private int pointCount;

    @Column(name = "length_m", nullable = false)
    private double lengthM;

    @Column(name = "start_lat", nullable = false) private double startLat;
    @Column(name = "start_lng", nullable = false) private double startLng;
    @Column(name = "end_lat", nullable = false) private double endLat;
    @Column(name = "end_lng", nullable = false) private double endLng;

    @Column(name = "route_id")
    private UUID routeId;

    @Column(name = "route_manual", nullable = false)
    @Builder.Default
    private boolean routeManual = false;

    @CreatedDate
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @LastModifiedDate
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
