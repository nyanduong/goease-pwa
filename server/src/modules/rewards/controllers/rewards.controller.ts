import type {
  Request,
  Response,
  RequestHandler,
  ErrorRequestHandler,
} from 'express';
import { z } from 'zod';
import {
  partnerSetupSchema,
  staffInviteSchema,
  proposalSchema,
  offerActionSchema,
  voucherCheckSchema,
  redemptionSchema,
  confirmationSchema,
  checkedVoucherSchema,
  redeemResultSchema,
  workspaceSchema,
  offersSchema,
  voucherSchema,
  walletSchema,
} from '@goease/contracts';
import type { rewardsService } from '../services/rewards.service.js';
import { RewardError, type RewardActor } from '../rules/rewards.rules.js';
function action(
  schema: z.ZodType,
  work: (req: Request, actor: RewardActor) => Promise<unknown>,
): RequestHandler {
  return async (req, res) => {
    const result = await work(req, {
      ...res.locals.account,
      requestId: res.locals.requestId,
    });
    // PostgreSQL timestamps cross the HTTP boundary as ISO strings.
    const data = schema.parse(JSON.parse(JSON.stringify(result)));
    res.json({ ok: true, data });
  };
}
function input<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success)
    throw new RewardError(
      400,
      'INVALID_INPUT',
      'Vui lòng kiểm tra các trường và thời gian hiệu lực.',
    );
  return parsed.data;
}
export function rewardsController(service: ReturnType<typeof rewardsService>) {
  const protect: RequestHandler = (req, res, next) => {
    if (req.method === 'POST') {
      if (
        req.get('Origin') !==
          (process.env.GOEASE_WEB_ORIGIN ?? 'http://localhost:5181') ||
        !req.is('application/json')
      )
        throw new RewardError(403, 'INVALID_ORIGIN', 'Yêu cầu không hợp lệ.');
      if (
        req.get('X-GoEase-Expected-Account-Id') !==
        String(res.locals.account.id)
      )
        throw new RewardError(
          409,
          'ACCOUNT_CONTEXT_CHANGED',
          'Tài khoản đã thay đổi. Vui lòng tải lại trang.',
        );
    }
    next();
  };
  const id = (req: Request) => input(z.uuid(), req.params.id);
  const errors: ErrorRequestHandler = (
    error: unknown,
    _req,
    res: Response,
    next,
  ) => {
    if (error instanceof RewardError) {
      res.status(error.status).json({
        ok: false,
        error: { code: error.code, message: error.message },
      });
      return;
    }
    next(error);
  };
  return {
    protect,
    errors,
    offers: action(offersSchema, () => service.offers()),
    workspace: action(workspaceSchema, (_, a) => service.workspace(a)),
    wallet: action(walletSchema, (_, a) => service.wallet(a)),
    onboard: action(confirmationSchema, (r, a) =>
      service.onboard(a, input(partnerSetupSchema, r.body)),
    ),
    accept: action(confirmationSchema, (r, a) => service.accept(a, id(r))),
    invite: action(confirmationSchema, (r, a) =>
      service.invite(a, input(staffInviteSchema, r.body)),
    ),
    disable: action(confirmationSchema, (r, a) => service.disable(a, id(r))),
    propose: action(confirmationSchema, (r, a) =>
      service.propose(a, input(proposalSchema, r.body)),
    ),
    moderate: action(confirmationSchema, (r, a) =>
      service.moderate(a, id(r), input(offerActionSchema, r.body)),
    ),
    claim: action(voucherSchema, (r, a) => service.claim(a, id(r))),
    check: action(checkedVoucherSchema, (r, a) =>
      service.check(a, input(voucherCheckSchema, r.body)),
    ),
    receipt: action(redeemResultSchema, (r, a) =>
      service.receipt(a, input(z.uuid(), r.params.venueId), id(r)),
    ),
    redeem: action(redeemResultSchema, (r, a) =>
      service.redeem(a, input(redemptionSchema, r.body)),
    ),
  };
}
