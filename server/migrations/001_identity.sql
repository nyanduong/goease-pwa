CREATE TABLE user_account (
 id uuid PRIMARY KEY,
 email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
 password_hash text NOT NULL,
 verified_at timestamptz,
 role text NOT NULL DEFAULT 'traveler' CHECK (role IN ('traveler','local_admin')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE email_challenge (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES user_account(id),
 code_hash text NOT NULL,
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
 consumed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX email_challenge_user ON email_challenge(user_id);
CREATE TABLE user_session (
 token_hash text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES user_account(id),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX user_session_user ON user_session(user_id);
CREATE TABLE audit_record (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid REFERENCES user_account(id),
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_record_user_time ON audit_record(user_id, created_at);
CREATE TABLE auth_rate_limit (
 key_hash text PRIMARY KEY,
 count integer NOT NULL CHECK (count > 0),
 expires_at timestamptz NOT NULL
);
