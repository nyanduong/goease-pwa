import type {
  OutingWrite,
  OutingCatalog,
  OutingShare,
} from '@goease/contracts';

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
export type ShareRecord = OutingShare & { snapshot: ShareSnapshot };
export type OutingAuditAction =
  'created' | 'updated' | 'deleted' | 'share_created' | 'share_revoked';
