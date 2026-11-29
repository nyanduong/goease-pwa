import type { Pool, PoolClient } from 'pg';
export class IdentityRepository {
  constructor(private readonly connection: Pool | PoolClient) {}
  async connect() {
    return new IdentityRepository(await (this.connection as Pool).connect());
  }
  release() {
    (this.connection as PoolClient).release();
  }
  begin() {
    return this.connection.query('BEGIN');
  }
  commit() {
    return this.connection.query('COMMIT');
  }
  rollback() {
    return this.connection.query('ROLLBACK');
  }
  promoteVerifiedTraveler(email: string) {
    return this.connection.query(
      "UPDATE user_account SET role='local_admin' WHERE email=$1 AND verified_at IS NOT NULL AND role='traveler' RETURNING id",
      [email],
    );
  }
  findSession(values: [tokenHash: string, localSkipVerification: boolean]) {
    return this.connection.query(
      'SELECT a.id,a.email,a.role FROM user_session s JOIN user_account a ON a.id=s.user_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND (a.verified_at IS NOT NULL OR $2)',
      values,
    );
  }
  incrementRate(values: [keyHash: string]) {
    return this.connection.query(
      `INSERT INTO auth_rate_limit(key_hash,count,expires_at) VALUES ($1,1,now()+interval '15 minutes')
    ON CONFLICT(key_hash) DO UPDATE SET count=CASE WHEN auth_rate_limit.expires_at<now() THEN 1 ELSE auth_rate_limit.count+1 END,
    expires_at=CASE WHEN auth_rate_limit.expires_at<now() THEN now()+interval '15 minutes' ELSE auth_rate_limit.expires_at END RETURNING count`,
      values,
    );
  }
  insertAccount(values: [id: string, email: string, passwordHash: string]) {
    return this.connection.query(
      'INSERT INTO user_account(id,email,password_hash) VALUES ($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id',
      values,
    );
  }
  auditLocalRegistration(values: [value: string]) {
    return this.connection.query(
      "INSERT INTO audit_record(user_id,action) VALUES ($1,'local_registration_without_verification')",
      values,
    );
  }
  lockAccount(values: [value: string]) {
    return this.connection.query(
      'SELECT * FROM user_account WHERE email=$1 FOR UPDATE',
      values,
    );
  }
  invalidateChallenges(values: [value: string]) {
    return this.connection.query(
      'UPDATE email_challenge SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL',
      values,
    );
  }
  insertChallenge(values: [id: string, userId: string, codeHash: string]) {
    return this.connection.query(
      "INSERT INTO email_challenge(id,user_id,code_hash,expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')",
      values,
    );
  }
  auditVerificationSent(values: [value: string]) {
    return this.connection.query(
      "INSERT INTO audit_record(user_id,action) VALUES ($1,'verification_sent')",
      values,
    );
  }
  verificationOwner(id: string) {
    return this.connection.query(
      "SELECT user_id FROM email_challenge WHERE id=$1 AND purpose='email_verification'",
      [id],
    );
  }
  lockChallenge(values: [value: string]) {
    return this.connection.query(
      "SELECT * FROM email_challenge WHERE id=$1 AND purpose='email_verification' FOR UPDATE",
      values,
    );
  }
  incrementAttempts(values: [value: string]) {
    return this.connection.query(
      'UPDATE email_challenge SET attempts=attempts+1 WHERE id=$1',
      values,
    );
  }
  auditVerification(values: [userId: string, action: string]) {
    return this.connection.query(
      'INSERT INTO audit_record(user_id,action) VALUES ($1,$2)',
      values,
    );
  }
  consumeChallenge(values: [value: string]) {
    return this.connection.query(
      'UPDATE email_challenge SET consumed_at=now() WHERE id=$1',
      values,
    );
  }
  verifyAccount(values: [value: string]) {
    return this.connection.query(
      'UPDATE user_account SET verified_at=now() WHERE id=$1',
      values,
    );
  }
  findAccount(values: [value: string]) {
    return this.connection.query(
      'SELECT * FROM user_account WHERE email=$1',
      values,
    );
  }
  auditLoginFailure(values: [userId: string | null]) {
    return this.connection.query(
      "INSERT INTO audit_record(user_id,action) VALUES ($1,'login_failed')",
      values,
    );
  }
  insertSession(values: [tokenHash: string, userId: string]) {
    return this.connection.query(
      "INSERT INTO user_session(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '8 hours')",
      values,
    );
  }
  auditLoginSuccess(values: [value: string]) {
    return this.connection.query(
      "INSERT INTO audit_record(user_id,action) VALUES ($1,'login_succeeded')",
      values,
    );
  }
  revokeSession(values: [value: string]) {
    return this.connection.query(
      'UPDATE user_session SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL RETURNING user_id',
      values,
    );
  }
  auditLogout(values: [value: string]) {
    return this.connection.query(
      "INSERT INTO audit_record(user_id,action) VALUES ($1,'logout')",
      values,
    );
  }

  accountById(id: string) {
    return this.connection.query(
      'SELECT * FROM user_account WHERE id=$1 FOR UPDATE',
      [id],
    );
  }
  profile(id: string) {
    return this.connection.query(
      'SELECT id,email,role,display_name,discovery_preferences FROM user_account WHERE id=$1',
      [id],
    );
  }
  saveProfile(id: string, name: string, preferences: string) {
    return this.connection.query(
      'UPDATE user_account SET display_name=$2,discovery_preferences=$3 WHERE id=$1',
      [id, name, preferences],
    );
  }
  audit(id: string, action: string) {
    return this.connection.query(
      'INSERT INTO audit_record(user_id,action) VALUES ($1,$2)',
      [id, action],
    );
  }
  recoveryChallenge(id: string, userId: string, codeHash: string) {
    return this.connection.query(
      "INSERT INTO email_challenge(id,user_id,code_hash,expires_at,purpose) VALUES ($1,$2,$3,now()+interval '10 minutes','password_recovery')",
      [id, userId, codeHash],
    );
  }
  recoveryOwner(id: string) {
    return this.connection.query(
      "SELECT user_id FROM email_challenge WHERE id=$1 AND purpose='password_recovery'",
      [id],
    );
  }
  lockRecovery(id: string) {
    return this.connection.query(
      "SELECT * FROM email_challenge WHERE id=$1 AND purpose='password_recovery' FOR UPDATE",
      [id],
    );
  }
  setPassword(id: string, hash: string, verify: boolean) {
    return this.connection.query(
      'UPDATE user_account SET password_hash=$2,verified_at=CASE WHEN $3 THEN coalesce(verified_at,now()) ELSE verified_at END WHERE id=$1',
      [id, hash, verify],
    );
  }
  revokeAll(id: string) {
    return this.connection.query(
      'UPDATE user_session SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
      [id],
    );
  }
  googleAccount(sub: string) {
    return this.connection.query(
      'SELECT * FROM user_account WHERE google_sub=$1 FOR UPDATE',
      [sub],
    );
  }
  createGoogle(id: string, email: string, hash: string, sub: string) {
    return this.connection.query(
      'INSERT INTO user_account(id,email,password_hash,google_sub,verified_at) VALUES ($1,$2,$3,$4,now()) ON CONFLICT DO NOTHING RETURNING *',
      [id, email, hash, sub],
    );
  }
}
