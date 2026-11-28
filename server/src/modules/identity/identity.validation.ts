import { z } from 'zod';
const email = z.string().trim().toLowerCase().email().max(254);
export const credentials = z
  .object({ email, password: z.string().min(12).max(128) })
  .strict();
export const verification = z
  .object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) })
  .strict();
