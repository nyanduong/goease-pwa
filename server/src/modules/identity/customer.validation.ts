import { z } from 'zod';
export const recoveryRequest = z
  .object({ email: z.string().trim().toLowerCase().email().max(254) })
  .strict();
export const recoveryReset = z
  .object({
    challengeId: z.string().uuid(),
    code: z.string().regex(/^\d{6}$/),
    password: z.string().min(6).max(128),
  })
  .strict();
export const passwordChange = z
  .object({
    currentPassword: z.string().min(6).max(128),
    password: z.string().min(6).max(128),
  })
  .strict();
export const profileUpdate = z
  .object({
    displayName: z.string().trim().max(80),
    discoveryPreferences: z.string().trim().max(500),
  })
  .strict();
