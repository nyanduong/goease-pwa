import type { ZodType } from 'zod';
import { TripError } from '../rules/trips.rules.js';

export function parseTripInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new TripError(
      400,
      'INVALID_INPUT',
      'Kiểm tra tên, ngày đi và các điểm trong lịch trình.',
    );
  return result.data;
}
