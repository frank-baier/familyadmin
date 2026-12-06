-- Route recognition: simplified GPS track per activity + recognised recurring routes (per user).
ALTER TABLE sport_activities ADD COLUMN source_file VARCHAR(255);

CREATE TABLE sport_routes (
    id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name                   VARCHAR(200),
    category               VARCHAR(20) NOT NULL,
    reference_activity_id  UUID REFERENCES sport_activities(id) ON DELETE SET NULL,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sport_routes_user ON sport_routes(user_id);

CREATE TABLE sport_activity_tracks (
    activity_id   UUID PRIMARY KEY REFERENCES sport_activities(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    polyline      TEXT NOT NULL,              -- Google encoded polyline, precision 5, simplified
    point_count   INTEGER NOT NULL,
    length_m      DOUBLE PRECISION NOT NULL,
    start_lat     DOUBLE PRECISION NOT NULL,
    start_lng     DOUBLE PRECISION NOT NULL,
    end_lat       DOUBLE PRECISION NOT NULL,
    end_lng       DOUBLE PRECISION NOT NULL,
    route_id      UUID REFERENCES sport_routes(id) ON DELETE SET NULL,
    route_manual  BOOLEAN NOT NULL DEFAULT false, -- user removed it from a route: detection leaves it alone
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sport_tracks_user ON sport_activity_tracks(user_id);
CREATE INDEX idx_sport_tracks_route ON sport_activity_tracks(route_id);
