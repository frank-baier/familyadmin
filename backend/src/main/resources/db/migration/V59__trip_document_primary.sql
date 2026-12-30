-- Per booking only the most important document is shown on the trip; the others stay
-- linked (so the trip folder still knows them) but are listed under "Weitere Belege".
ALTER TABLE trip_documents
    ADD COLUMN booking_ref   VARCHAR(100),
    ADD COLUMN doc_role      VARCHAR(30),
    ADD COLUMN flight_number VARCHAR(20),
    ADD COLUMN hotel         VARCHAR(200),
    ADD COLUMN is_primary    BOOLEAN NOT NULL DEFAULT TRUE;
