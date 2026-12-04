import { z } from 'zod';
const label = z.string().trim().min(1).max(160);
const note = z.string().trim().min(1).max(600);
const quota = z.number().int().min(1).max(100000);
export const partnerSetupSchema = z.strictObject({
  partner: label,
  venue: label,
  managerEmail: z.email().max(254).toLowerCase(),
  quota,
});
export const staffInviteSchema = z.strictObject({
  venueId: z.uuid(),
  email: z.email().max(254).toLowerCase(),
});
export const proposalSchema = z
  .strictObject({
    venueId: z.uuid(),
    previousId: z.uuid().optional(),
    title: label,
    benefit: label,
    conditions: note,
    sponsor: label,
    quota,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
  })
  .refine((x) => Date.parse(x.endsAt) > Date.parse(x.startsAt), {
    message: 'Khoảng thời gian không hợp lệ.',
  });
export const offerActionSchema = z.strictObject({
  action: z.enum(['publish', 'pause']),
  reason: note,
});
export const voucherCheckSchema = z.strictObject({
  venueId: z.uuid(),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-F0-9]{16}$/),
});
export const redemptionSchema = voucherCheckSchema.extend({
  operationId: z.uuid(),
});
const offer = z.object({
  id: z.uuid(),
  venueId: z.uuid(),
  partner: label,
  venue: label,
  title: label,
  benefit: label,
  conditions: note,
  sponsor: label,
  quota,
  version: z.number().int(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  status: z.enum(['pending', 'live', 'paused', 'superseded']),
  claimed: z.number().int(),
  remaining: z.number().int().nonnegative(),
});
const voucher = z.object({
  code: z.string(),
  title: label,
  venue: label,
  benefit: label,
  conditions: note,
  endsAt: z.iso.datetime(),
  status: z.enum(['issued', 'redeemed', 'expired', 'void']),
});
const assignment = z.object({
  id: z.uuid(),
  venueId: z.uuid(),
  venue: label,
  partner: label,
  email: z.email(),
  role: z.enum(['manager', 'staff']),
  status: z.enum(['invited', 'active', 'disabled']),
});
export const redeemResultSchema = z.object({
  outcome: z.enum([
    'redeemed',
    'already_used',
    'unavailable',
    'expired',
    'void',
  ]),
  at: z.iso.datetime(),
});
export const offersSchema = z.array(offer);
export const walletSchema = z.array(voucher);
export const workspaceSchema = z.object({
  partners: z.array(
    z.object({
      venueId: z.uuid(),
      partner: label,
      venue: label,
      managerEmail: z.email().nullable(),
      managerActive: z.boolean(),
      quota,
    }),
  ),
  assignments: z.array(assignment),
  invitations: z.array(assignment),
  staff: z.array(assignment),
  offers: offersSchema,
  history: z.array(
    z.object({
      venueId: z.uuid(),
      venue: label,
      email: z.email(),
      at: z.iso.datetime(),
      outcome: redeemResultSchema.shape.outcome,
    }),
  ),
});
export const voucherSchema = voucher;
export const confirmationSchema = z.object({ id: z.uuid() });
export const checkedVoucherSchema = z.object({
  title: label,
  venue: label,
  benefit: label,
});
export type RewardOffer = z.infer<typeof offer>;
export type RewardWorkspace = z.infer<typeof workspaceSchema>;
export type RewardVoucher = z.infer<typeof voucher>;
export type OfferProposal = z.infer<typeof proposalSchema>;
export type RedeemResult = z.infer<typeof redeemResultSchema>;
