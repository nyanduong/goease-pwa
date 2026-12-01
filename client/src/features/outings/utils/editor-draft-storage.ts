import { z } from 'zod';
import type { Outing } from '@goease/contracts';

const editorDraftKey = (accountId: string, outingId: string) =>
  `goease_outing_editor_${accountId}_${outingId}_v1`;

const editorChoiceSchema = z.object({
  catalogItemId: z.string().uuid(),
  note: z.string().max(500).nullable(),
});

const editorDraftSchema = z.object({
  outingId: z.string().uuid(),
  ownerId: z.string().uuid(),
  baseVersion: z.number().int().positive(),
  title: z.string().max(120),
  proposedTime: z.string().nullable(),
  items: z.array(editorChoiceSchema).max(5),
  dirty: z.boolean(),
});

export type SavedOutingEditorChoice = z.infer<typeof editorChoiceSchema>;
export type SavedOutingEditorDraft = z.infer<typeof editorDraftSchema>;

// Authoritative in-session memory store (null = explicitly cleared in session).
// Checked BEFORE localStorage so QuotaExceededError / removeItem failures never
// revert newer in-memory edits back to stale disk data.
const memoryEditorStore = new Map<string, SavedOutingEditorDraft | null>();

export function loadSavedEditorDraft(
  accountId: string,
  outingId: string,
): SavedOutingEditorDraft | null {
  const key = editorDraftKey(accountId, outingId);
  if (memoryEditorStore.has(key)) {
    const mem = memoryEditorStore.get(key) ?? null;
    if (mem && mem.ownerId === accountId && mem.outingId === outingId) {
      return mem;
    }
    return null;
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = editorDraftSchema.safeParse(JSON.parse(raw));
      if (
        parsed.success &&
        parsed.data.ownerId === accountId &&
        parsed.data.outingId === outingId
      ) {
        memoryEditorStore.set(key, parsed.data);
        return parsed.data;
      }
    }
  } catch {
    // Storage unreadable; nothing in memory yet
  }
  return null;
}

export function saveSavedEditorDraft(draft: SavedOutingEditorDraft): boolean {
  const key = editorDraftKey(draft.ownerId, draft.outingId);
  memoryEditorStore.set(key, draft);
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedEditorDraft(
  accountId: string,
  outingId: string,
): void {
  const key = editorDraftKey(accountId, outingId);
  memoryEditorStore.set(key, null);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors; memory store already records cleared state
  }
}

export function addChoiceToSavedEditorDraft(
  accountId: string,
  serverOrDraft: Outing | SavedOutingEditorDraft,
  catalogItemId: string,
):
  | { ok: true; persistedToStorage: boolean }
  | { ok: false; reason: 'duplicate' | 'limit' } {
  const outingId =
    'outingId' in serverOrDraft ? serverOrDraft.outingId : serverOrDraft.id;
  const existing = loadSavedEditorDraft(accountId, outingId);

  const base: SavedOutingEditorDraft = existing ?? {
    outingId,
    ownerId: accountId,
    baseVersion:
      'baseVersion' in serverOrDraft
        ? serverOrDraft.baseVersion
        : serverOrDraft.version,
    title: serverOrDraft.title,
    proposedTime: serverOrDraft.proposedTime,
    items: serverOrDraft.items.map((i) => ({
      catalogItemId: i.catalogItemId.toLowerCase(),
      note: i.note,
    })),
    dirty: false,
  };

  const normalizedId = catalogItemId.toLowerCase();
  if (base.items.some((i) => i.catalogItemId === normalizedId)) {
    return { ok: false, reason: 'duplicate' };
  }
  if (base.items.length >= 5) {
    return { ok: false, reason: 'limit' };
  }

  const persistedToStorage = saveSavedEditorDraft({
    ...base,
    items: [...base.items, { catalogItemId: normalizedId, note: null }],
    dirty: true,
  });

  return { ok: true, persistedToStorage };
}
