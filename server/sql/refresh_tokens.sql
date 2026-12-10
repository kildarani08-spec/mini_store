CREATE TABLE IF NOT EXISTS refresh_tokens (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,       -- we never store the real token
  family_id UUID NOT NULL,                   -- all tokens from ONE login
  used_at TIMESTAMPTZ,                       -- NULL = not used yet
  expires_at TIMESTAMPTZ NOT NULL,           -- 7 days idle limit
  family_expires_at TIMESTAMPTZ NOT NULL,    -- 30 days max after login
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens (family_id);