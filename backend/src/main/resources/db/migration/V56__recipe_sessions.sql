-- Sign-in per device that lasts a year but opens the recipes only. Kept apart from
-- refresh_tokens so that such a key can never be exchanged for a full session.
CREATE TABLE recipe_sessions (
    id           UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   TEXT        NOT NULL UNIQUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at   TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_recipe_sessions_user ON recipe_sessions(user_id);

-- Full sign-ins last a week again: shorten those that were extended to a year.
UPDATE refresh_tokens SET expires_at = NOW() + INTERVAL '7 days' WHERE expires_at > NOW() + INTERVAL '7 days';
