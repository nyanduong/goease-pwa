import { createDatabasePool } from '../../infrastructure/database.js';
const email = process.env.GOEASE_ADMIN_EMAIL?.trim().toLowerCase();
const url = process.env.GOEASE_DATABASE_URL;
if (
  !email ||
  !url ||
  !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
) {
  throw new Error('Set GOEASE_ADMIN_EMAIL and a local GOEASE_DATABASE_URL.');
}
const pool = createDatabasePool(url);
const client = await pool.connect();
try {
  await client.query('BEGIN');
  const result = await client.query(
    "UPDATE user_account SET role='local_admin' WHERE email=$1 AND verified_at IS NOT NULL AND role='traveler' RETURNING id",
    [email],
  );
  if (!result.rowCount) throw new Error('A verified Traveler is required.');
  await client.query(
    "INSERT INTO audit_record(user_id,action) VALUES ($1,'local_admin_bootstrap')",
    [result.rows[0].id],
  );
  await client.query('COMMIT');
  console.log('Verified local account granted local_admin.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
