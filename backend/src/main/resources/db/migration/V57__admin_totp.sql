-- Second factor (TOTP, RFC 6238) for the admins' password emergency access.
-- Secrets are stored AES-GCM encrypted (key derived from JWT_SECRET), backup codes as SHA-256 hashes.
CREATE TABLE user_totp (
    user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret         TEXT,          -- active secret, NULL until a setup is confirmed
    pending_secret TEXT,          -- secret of a setup not confirmed yet
    enabled_at     TIMESTAMPTZ,
    last_step      BIGINT NOT NULL DEFAULT 0,  -- last accepted 30-second step: a code works only once
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE totp_backup_codes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash  VARCHAR(64) NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX totp_backup_codes_user_idx ON totp_backup_codes (user_id);
