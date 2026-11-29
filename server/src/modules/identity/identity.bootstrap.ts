import { createDatabasePool } from '../../infrastructure/database.js';
import { IdentityRepository } from './repositories/identity.repository.js';
import { bootstrapAdmin } from './services/admin-bootstrap.service.js';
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
try {
  await bootstrapAdmin(new IdentityRepository(pool), email);
  console.log('Verified local account granted local_admin.');
} finally {
  await pool.end();
}
