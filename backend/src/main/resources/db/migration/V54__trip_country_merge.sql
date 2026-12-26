-- Country of the travel destination (German name, e.g. "Ägypten"), used to suggest
-- merging trips that go to the same country within four weeks of each other.
ALTER TABLE trips ADD COLUMN country VARCHAR(100);

-- Merge suggestions the user turned down, stored as unordered pairs (trip_a < trip_b).
CREATE TABLE trip_merge_dismissals (
    trip_a     UUID        NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    trip_b     UUID        NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (trip_a, trip_b)
);
