import type { OutingWrite, OutingCatalog } from '@goease/contracts';

export type OutingRecord = OutingWrite & {
  id: string;
  version: number;
  creationKey: string;
  creationHash: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type OutingActor = { id: string; requestId: string };
export type ShareSnapshot = {
  title: string;
  proposedTime: string | null;
  timeZone: 'Asia/Ho_Chi_Minh';
  items: { position: number; catalogVersion: number; catalog: OutingCatalog }[];
};
export type PublicShareRecord = {
  createdAt: string;
  expiresAt: string;
} & (
  | { mode: 'snapshot'; snapshot: ShareSnapshot }
  | {
      mode: 'live';
      selection: string[];
      title: string;
      proposedTime: string | null;
      updatedAt: string;
      version: number;
    }
);
export type OutingAuditAction =
  | 'created'
  | 'updated'
  | 'deleted'
  | 'share_created'
  | 'share_revoked'
  | 'share_expiry_updated';
