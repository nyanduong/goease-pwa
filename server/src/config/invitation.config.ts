export function readInvitationKey(env: NodeJS.ProcessEnv): Buffer | undefined {
  const key = env.GOEASE_INVITATION_KEY;
  if (!key) return undefined;
  if (!/^[0-9a-f]{64}$/i.test(key))
    throw new Error(
      'GOEASE_INVITATION_KEY must encode 32 bytes in hexadecimal.',
    );
  return Buffer.from(key, 'hex');
}
