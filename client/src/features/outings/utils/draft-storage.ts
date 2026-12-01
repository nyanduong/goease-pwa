import { z } from 'zod';
import { outingCreateSchema } from '@goease/contracts';

const LEGACY_DRAFT_KEY = 'goease_outing_draft_v1';
const GUEST_DRAFT_KEY = 'goease_outing_draft_guest_v1';
const userDraftKey = (accountId: string) =>
  `goease_outing_draft_user_${accountId}_v1`;

const draftPreviewSchema = z.object({
  id: z.string(),
  kind: z.enum(['place', 'experience', 'event']),
  title: z.string(),
  summary: z.string(),
  areaCode: z.string(),
  imageUrl: z.string().nullable(),
  priceLabel: z.string(),
  scheduleLabel: z.string(),
});

const draftItemSchema = z.object({
  catalogItemId: z.string().uuid(),
  note: z.string().max(500).nullable(),
  preview: draftPreviewSchema,
});

const localDraftSchema = z.object({
  title: z.string().max(120),
  proposedTime: z.string().nullable(),
  items: z.array(draftItemSchema).max(5),
  pendingCreate: outingCreateSchema.nullable(),
});

const legacyDraftSchema = localDraftSchema.extend({
  ownerScope: z.string(),
});

export type LocalDraftPreview = z.infer<typeof draftPreviewSchema>;
export type LocalDraftItem = z.infer<typeof draftItemSchema>;
export type LocalOutingDraft = z.infer<typeof localDraftSchema>;

export function createEmptyLocalDraft(): LocalOutingDraft {
  return {
    title: 'Kèo đi chơi mới',
    proposedTime: null,
    items: [],
    pendingCreate: null,
  };
}

export function isDraftMeaningful(draft: LocalOutingDraft): boolean {
  return (
    draft.items.length > 0 ||
    draft.proposedTime !== null ||
    draft.title.trim() !== 'Kèo đi chơi mới' ||
    draft.pendingCreate !== null
  );
}

function getKey(scope: string): string {
  return scope === 'guest' ? GUEST_DRAFT_KEY : userDraftKey(scope);
}

export function loadScopedDraft(scope: string): {
  draft: LocalOutingDraft;
  storageWarning: string | null;
} {
  try {
    const raw = window.localStorage.getItem(getKey(scope));
    if (!raw) {
      return { draft: createEmptyLocalDraft(), storageWarning: null };
    }
    const parsed = localDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { draft: createEmptyLocalDraft(), storageWarning: null };
    }
    return { draft: parsed.data, storageWarning: null };
  } catch {
    return {
      draft: createEmptyLocalDraft(),
      storageWarning:
        'Trình duyệt không cho phép lưu nháp cục bộ. Nháp chỉ được giữ trong phiên hiện tại.',
    };
  }
}

export function loadLegacyDraftForScope(scope: string): LocalOutingDraft | null {
  try {
    const raw = window.localStorage.getItem(LEGACY_DRAFT_KEY);
    if (!raw) return null;
    const parsed = legacyDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    if (parsed.data.ownerScope !== scope) return null;
    const rest: LocalOutingDraft = {
      title: parsed.data.title,
      proposedTime: parsed.data.proposedTime,
      items: parsed.data.items,
      pendingCreate: parsed.data.pendingCreate,
    };
    return isDraftMeaningful(rest) ? rest : null;
  } catch {
    return null;
  }
}

export function clearLegacyDraft(): void {
  try {
    window.localStorage.removeItem(LEGACY_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveScopedDraft(
  scope: string,
  draft: LocalOutingDraft,
): { ok: boolean; warning: string | null } {
  try {
    window.localStorage.setItem(getKey(scope), JSON.stringify(draft));
    return { ok: true, warning: null };
  } catch {
    return {
      ok: false,
      warning: 'Không thể lưu nháp vào bộ nhớ trình duyệt.',
    };
  }
}

export function clearScopedDraft(scope: string): void {
  try {
    window.localStorage.removeItem(getKey(scope));
  } catch {
    // Ignore storage errors on clear
  }
}
