import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
export const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export async function hashSecret(
  value: string,
  salt = randomBytes(16).toString('hex'),
) {
  const key = await new Promise<Buffer>((resolve, reject) => {
    scrypt(
      value,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, result) => (error ? reject(error) : resolve(result)),
    );
  });
  return salt + ':' + key.toString('hex');
}
export async function matches(value: string, encoded: string) {
  const computed = await hashSecret(value, encoded.split(':')[0]);
  return timingSafeEqual(Buffer.from(computed), Buffer.from(encoded));
}
