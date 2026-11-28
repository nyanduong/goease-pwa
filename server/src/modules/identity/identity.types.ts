export type IdentityResult = { status: number; body: unknown; token?: string };
export class IdentityError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
