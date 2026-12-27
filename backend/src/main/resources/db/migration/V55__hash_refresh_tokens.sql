-- Sign-ins now last a year per device: keep only the hash of each key, so that a database
-- backup does not open anybody's session. Existing sign-ins stay valid.
ALTER TABLE refresh_tokens ALTER COLUMN jti TYPE TEXT;
UPDATE refresh_tokens SET jti = encode(sha256(convert_to(jti, 'UTF8')), 'hex');
