import { z } from 'zod';
import { OutingError } from '../rules/outings.rules.js';

export function parseOutingInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    throw new OutingError(
      400,
      'INVALID_INPUT',
      'Thông tin kèo không hợp lệ. Kiểm tra tên, thời gian và tối đa 5 lựa chọn không trùng.',
    );
  return parsed.data;
}
export const outingId = (value: unknown) =>
  parseOutingInput(
    z.uuid().transform((id) => id.toLowerCase()),
    value,
  );
