import { createHash, randomBytes } from 'node:crypto';
import type { z } from 'zod';
import type {
  OfferProposal,
  partnerSetupSchema,
  staffInviteSchema,
  offerActionSchema,
  redemptionSchema,
  voucherCheckSchema,
  RedeemResult,
} from '@goease/contracts';
import type { rewardsRepository } from '../repositories/rewards.repository.js';
import {
  conflict,
  requireScope,
  RewardError,
  type RewardActor,
} from '../rules/rewards.rules.js';
export function rewardsService(
  transaction: ReturnType<typeof rewardsRepository>,
) {
  return {
    offers: () => transaction((q) => q.offers()),
    workspace: (actor: RewardActor) =>
      transaction(async (q) => ({
        ...(await q.team(actor)),
        offers: await q.offers(actor),
        history: await q.history(actor.id),
      })),
    wallet: (actor: RewardActor) => transaction((q) => q.wallet(actor.id)),
    onboard: (actor: RewardActor, input: z.infer<typeof partnerSetupSchema>) =>
      transaction(async (q) => {
        requireScope(actor.role === 'local_admin');
        const id = await q.createPartner(
          input.partner,
          input.quota,
          actor.id,
          input.venue,
        );
        await q.invite(id, input.managerEmail, 'manager', actor.id);
        await q.audit(
          actor,
          id,
          'partner_verified',
          'Xác minh chủ thể, điểm bán và mời quản lý trong môi trường test.',
        );
        return { id };
      }),
    accept: (actor: RewardActor, id: string) =>
      transaction(async (q) => {
        requireScope(await q.accept(id, actor));
        await q.audit(actor, id, 'invitation_accepted', 'Đồng ý lời mời.');
        return { id };
      }),
    invite: (actor: RewardActor, input: z.infer<typeof staffInviteSchema>) =>
      transaction(async (q) => {
        requireScope(await q.scope(actor.id, input.venueId, 'manager'));
        const id = await q.invite(
          input.venueId,
          input.email,
          'staff',
          actor.id,
        );
        if (!id)
          conflict('Điểm này đã có lời mời hoặc phân quyền cho email đó.');
        await q.audit(actor, id, 'staff_invited', 'Mời nhân viên xác minh mã.');
        return { id };
      }),
    disable: (actor: RewardActor, id: string) =>
      transaction(async (q) => {
        const assignment = await q.assignment(id);
        requireScope(
          assignment?.role === 'staff' &&
            (await q.scope(actor.id, assignment.venue_id, 'manager')),
        );
        await q.disable(id);
        await q.audit(actor, id, 'staff_disabled', 'Dừng quyền tại điểm bán.');
        return { id };
      }),
    propose: (actor: RewardActor, input: OfferProposal) =>
      transaction(async (q) => {
        requireScope(await q.scope(actor.id, input.venueId, 'manager'));
        if (Date.parse(input.endsAt) <= Date.now())
          conflict('Hạn dùng phải ở tương lai.');
        const prior = input.previousId
          ? await q.lockOffer(input.previousId)
          : undefined;
        if (input.previousId) {
          requireScope(prior?.venue_id === input.venueId);
          if ((await q.latest(prior.family_id)).id !== prior.id)
            conflict('Đã có phiên bản mới hơn.');
        }
        const id = await q.propose(
          input,
          prior?.family_id,
          prior ? prior.version + 1 : 1,
        );
        await q.audit(actor, id, 'terms_submitted', 'Gửi điều khoản để duyệt.');
        return { id };
      }),
    moderate: (
      actor: RewardActor,
      id: string,
      input: z.infer<typeof offerActionSchema>,
    ) =>
      transaction(async (q) => {
        requireScope(actor.role === 'local_admin');
        const row = await q.lockOffer(id);
        if (!row)
          throw new RewardError(404, 'NOT_FOUND', 'Không tìm thấy ưu đãi.');
        if (input.action === 'publish') {
          if (
            !['pending', 'paused'].includes(row.status) ||
            (await q.latest(row.family_id)).id !== id ||
            row.ends_at.getTime() <= Date.now()
          )
            conflict('Phiên bản này không còn có thể phát hành.');
          await q.retireOthers(row.family_id, id);
          await q.status(id, 'live');
        } else {
          if (row.status !== 'live')
            conflict('Chỉ có thể tạm dừng ưu đãi đang phát hành.');
          await q.status(id, 'paused');
        }
        await q.audit(actor, id, input.action, input.reason);
        return { id };
      }),
    claim: (actor: RewardActor, id: string) =>
      transaction(async (q) => {
        requireScope(actor.role === 'traveler');
        const row = await q.lockOffer(id);
        if (!row)
          throw new RewardError(404, 'NOT_FOUND', 'Không tìm thấy ưu đãi.');
        const [existing] = await q.wallet(actor.id, row.family_id);
        if (existing) return existing;
        if (!row.active || row.status !== 'live')
          conflict('Ưu đãi hiện không nhận được.');
        const usage = await q.usage(row.family_id, row.partner_id);
        if (usage.offer >= row.quota || usage.merchant >= row.partner_quota)
          conflict('Đã hết lượt nhận ưu đãi.');
        await q.issue(
          actor.id,
          id,
          row.family_id,
          randomBytes(8).toString('hex').toUpperCase(),
        );
        return (await q.wallet(actor.id, row.family_id))[0];
      }),
    check: (actor: RewardActor, input: z.infer<typeof voucherCheckSchema>) =>
      transaction(async (q) => {
        requireScope(await q.scope(actor.id, input.venueId, 'staff'));
        const row = await q.lookup(input.code, input.venueId);
        if (!row) conflict('Mã không hợp lệ tại điểm này.');
        if (row.used) conflict('Mã đã sử dụng.');
        if (row.expired || row.voided_at)
          conflict('Mã hết hạn hoặc đã ngừng hiệu lực.');
        return { title: row.title, venue: row.venue, benefit: row.benefit };
      }),
    receipt: (actor: RewardActor, venueId: string, key: string) =>
      transaction(async (q) => {
        const assignment = await q.scope(actor.id, venueId, 'staff');
        requireScope(assignment);
        const result = await q.receipt(assignment, key);
        if (!result)
          throw new RewardError(
            404,
            'NOT_FOUND',
            'Chưa có kết quả xác nhận cho lần này.',
          );
        return { outcome: result.outcome, at: result.at };
      }),
    redeem: (actor: RewardActor, input: z.infer<typeof redemptionSchema>) =>
      transaction(async (q) => {
        const assignment = await q.scope(actor.id, input.venueId, 'staff');
        requireScope(assignment);
        const digest = createHash('sha256').update(input.code).digest('hex');
        const receipt = await q.receipt(assignment, input.operationId);
        if (receipt) {
          if (receipt.code_digest !== digest)
            conflict('Yêu cầu này đã được dùng cho mã khác.');
          return { outcome: receipt.outcome, at: receipt.at };
        }
        const row = await q.lookup(input.code, input.venueId);
        let outcome: RedeemResult['outcome'] = 'redeemed';
        if (!row) outcome = 'unavailable';
        else if (row.used) outcome = 'already_used';
        else if (row.voided_at) outcome = 'void';
        else if (row.expired) outcome = 'expired';
        return q.attempt(
          assignment,
          input.operationId,
          digest,
          row?.id ?? null,
          outcome,
        );
      }),
  };
}
