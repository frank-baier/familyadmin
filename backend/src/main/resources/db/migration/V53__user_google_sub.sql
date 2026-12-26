-- Google sign-in: Google's stable account ID ("sub" of its ID token), set when a user links
-- their Google account. NULL = not linked.
ALTER TABLE users ADD COLUMN google_sub VARCHAR(255);
CREATE UNIQUE INDEX users_google_sub_key ON users (google_sub) WHERE google_sub IS NOT NULL;
