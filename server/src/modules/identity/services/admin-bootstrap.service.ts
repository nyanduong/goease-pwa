import type { IdentityRepository } from '../repositories/identity.repository.js';

export async function bootstrapAdmin(
  repository: IdentityRepository,
  email: string,
) {
  const client = await repository.connect();
  try {
    await client.begin();
    const result = await client.promoteVerifiedTraveler(email);
    if (!result.rowCount) throw new Error('A verified Traveler is required.');
    await client.audit(result.rows[0].id, 'local_admin_bootstrap');
    await client.commit();
  } catch (error) {
    await client.rollback();
    throw error;
  } finally {
    client.release();
  }
}
