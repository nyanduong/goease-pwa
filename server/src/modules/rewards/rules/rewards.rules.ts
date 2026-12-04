export class RewardError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function requireScope(condition: unknown): asserts condition {
  if (!condition)
    throw new RewardError(
      403,
      'FORBIDDEN',
      'Bạn chưa được phân quyền cho thao tác tại điểm này.',
    );
}
export function conflict(message: string): never {
  throw new RewardError(409, 'CONFLICT', message);
}
export type RewardActor = {
  id: string;
  email: string;
  role: string;
  requestId: string;
};
