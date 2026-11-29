ALTER TABLE user_account
 ADD COLUMN display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 80),
 ADD COLUMN discovery_preferences text NOT NULL DEFAULT '' CHECK (char_length(discovery_preferences) <= 500),
 ADD COLUMN google_sub text UNIQUE;
ALTER TABLE email_challenge
 ADD COLUMN purpose text NOT NULL DEFAULT 'email_verification'
 CHECK (purpose IN ('email_verification', 'password_recovery'));
CREATE INDEX email_challenge_purpose ON email_challenge(user_id, purpose);
