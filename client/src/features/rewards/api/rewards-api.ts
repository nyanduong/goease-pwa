import {
  offersSchema,
  walletSchema,
  workspaceSchema,
  confirmationSchema,
  voucherSchema,
  checkedVoucherSchema,
  redeemResultSchema,
} from '@goease/contracts';
import { getApi, mutateApi } from '../../../shared/api/client';
function read<T>(schema: { parse: (v: unknown) => T }) {
  return (body: unknown) =>
    schema.parse((body as { data?: unknown } | null)?.data);
}
function get<T>(
  path: string,
  schema: { parse: (v: unknown) => T },
  signal: AbortSignal,
) {
  return getApi(`/rewards/${path}`, read(schema), signal);
}
function post<T>(
  account: string,
  path: string,
  body: unknown,
  schema: { parse: (v: unknown) => T },
) {
  return mutateApi(
    `/rewards/${path}`,
    'POST',
    body,
    read(schema),
    { 'X-GoEase-Expected-Account-Id': account },
    AbortSignal.timeout(10000),
  );
}
export const rewardsApi = {
  offers: (signal: AbortSignal) => get('offers', offersSchema, signal),
  wallet: (signal: AbortSignal) => get('wallet', walletSchema, signal),
  workspace: (signal: AbortSignal) => get('workspace', workspaceSchema, signal),
  change: (account: string, path: string, body: unknown) =>
    post(account, path, body, confirmationSchema),
  claim: (account: string, id: string) =>
    post(account, `offers/${id}/claim`, {}, voucherSchema),
  check: (account: string, venueId: string, code: string) =>
    post(account, 'vouchers/check', { venueId, code }, checkedVoucherSchema),
  receipt: (venueId: string, key: string) =>
    get(
      `venues/${venueId}/redemptions/${key}`,
      redeemResultSchema,
      AbortSignal.timeout(10000),
    ),
  redeem: (
    account: string,
    venueId: string,
    code: string,
    operationId: string,
  ) =>
    post(
      account,
      'redemptions',
      { venueId, code, operationId },
      redeemResultSchema,
    ),
};
