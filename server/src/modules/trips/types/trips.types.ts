import type { TripInvitation, TripWrite } from '@goease/contracts';

export type TripRecord = TripWrite & {
  id: string;
  version: number;
  updatedAt: string;
};

export type TripGrant = TripInvitation & { hash: string; active: boolean };
export type TripActor = { id: string; requestId: string };
export type TripAuditAction =
  'created' | 'updated' | 'deleted' | 'invited' | 'expiry_changed' | 'revoked';
