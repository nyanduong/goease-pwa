import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CatalogItem, Outing, OutingCreate } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import {
  formatPriceLabel,
  formatScheduleLabel,
} from '../../discover/utils/format-discovery';
import { useAuthSession } from '../../identity/hooks/use-auth-session';
import { createOuting } from '../api/outings-api';
import {
  clearLegacyDraft,
  clearScopedDraft,
  createEmptyLocalDraft,
  isDraftMeaningful,
  loadLegacyDraftForScope,
  loadScopedDraft,
  saveScopedDraft,
  type LocalOutingDraft,
} from '../utils/draft-storage';

export type AddChoiceResult =
  | { ok: true }
  | { ok: false; reason: 'duplicate' | 'limit' | 'busy' };

export type SaveDraftOutcome =
  | { kind: 'saved'; outing: Outing }
  | { kind: 'reconciled_old'; oldOuting: Outing }
  | { kind: 'stale' }
  | { kind: 'error' };

export interface DraftCollision {
  source: 'guest' | 'legacy';
  incoming: LocalOutingDraft;
}

interface LocalOutingDraftContextValue {
  draft: LocalOutingDraft;
  activeScope: string;
  storageWarning: string | null;
  saving: boolean;
  saveError: string | null;
  reconciledOuting: Outing | null;
  collision: DraftCollision | null;
  addChoice: (item: CatalogItem) => AddChoiceResult;
  removeChoice: (catalogItemId: string) => void;
  moveChoice: (index: number, direction: -1 | 1) => void;
  updateNote: (catalogItemId: string, note: string) => void;
  setTitle: (title: string) => void;
  setProposedTime: (iso: string | null) => void;
  resetDraft: () => void;
  resolveCollision: (choice: 'keep_current' | 'use_incoming') => void;
  saveDraftToAccount: () => Promise<SaveDraftOutcome>;
  clearSaveError: () => void;
}

const LocalOutingDraftContext =
  createContext<LocalOutingDraftContextValue | null>(null);

function canonicalizeInstant(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

function toOutingWrite(draft: LocalOutingDraft): OutingCreate['outing'] {
  const trimmedTitle = draft.title.trim() || 'Kèo đi chơi mới';
  const items = draft.items.map((item) => ({
    catalogItemId: item.catalogItemId.toLowerCase(),
    note: item.note && item.note.trim().length > 0 ? item.note.trim() : null,
  }));
  return {
    title: trimmedTitle.slice(0, 120),
    proposedTime: canonicalizeInstant(draft.proposedTime),
    status: items.length > 0 ? 'ready' : 'draft',
    items,
  };
}

function isSameOutingWrite(
  a: OutingCreate['outing'],
  b: OutingCreate['outing'],
): boolean {
  if (
    a.title !== b.title ||
    a.status !== b.status ||
    canonicalizeInstant(a.proposedTime) !== canonicalizeInstant(b.proposedTime) ||
    a.items.length !== b.items.length
  ) {
    return false;
  }
  return a.items.every(
    (item, idx) =>
      item.catalogItemId === b.items[idx]?.catalogItemId &&
      item.note === b.items[idx]?.note,
  );
}

export function LocalOutingDraftProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { status, account, verifyCurrentAccount } = useAuthSession();
  const [activeScope, setActiveScope] = useState<string>('guest');
  const [draft, setDraft] = useState<LocalOutingDraft>(() => {
    const scoped = loadScopedDraft('guest');
    if (isDraftMeaningful(scoped.draft)) return scoped.draft;
    const legacyGuest = loadLegacyDraftForScope('guest');
    if (legacyGuest) {
      const saved = saveScopedDraft('guest', legacyGuest);
      if (saved.ok) clearLegacyDraft();
      return legacyGuest;
    }
    return scoped.draft;
  });
  const [storageWarning, setStorageWarning] = useState<string | null>(
    () => loadScopedDraft('guest').storageWarning,
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reconciledOuting, setReconciledOuting] = useState<Outing | null>(null);
  const [collision, setCollision] = useState<DraftCollision | null>(null);

  const latestScopeRef = useRef(activeScope);
  latestScopeRef.current = activeScope;
  const draftRevisionRef = useRef(0);
  const savingRef = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const persist = useCallback((scope: string, next: LocalOutingDraft): boolean => {
    draftRevisionRef.current += 1;
    setDraft(next);
    const res = saveScopedDraft(scope, next);
    setStorageWarning(res.warning);
    return res.ok;
  }, []);

  useEffect(() => {
    if (status === 'loading' || status === 'error') {
      return;
    }

    if (status === 'guest') {
      if (activeScope !== 'guest') {
        const guestLoaded = loadScopedDraft('guest');
        setActiveScope('guest');
        setDraft(guestLoaded.draft);
        setStorageWarning(guestLoaded.storageWarning);
        setSaveError(null);
        setReconciledOuting(null);
        setCollision(null);
      }
      return;
    }

    if (status === 'authenticated' && account) {
      // Only traveler accounts own Outings drafts; Admin keeps guest draft untouched
      if (account.role !== 'traveler') {
        return;
      }

      const targetScope = account.id;
      if (activeScope === targetScope) return;

      const inMemoryGuest =
        activeScope === 'guest' && isDraftMeaningful(draftRef.current)
          ? draftRef.current
          : null;
      const storedGuest = loadScopedDraft('guest').draft;
      const guestCandidate =
        inMemoryGuest ?? (isDraftMeaningful(storedGuest) ? storedGuest : null);

      const userLoaded = loadScopedDraft(targetScope);
      const userHasDraft = isDraftMeaningful(userLoaded.draft);
      const legacyUser = loadLegacyDraftForScope(targetScope);

      if (guestCandidate && userHasDraft) {
        // Collision: both guest and account have meaningful drafts; let user choose
        setActiveScope(targetScope);
        setDraft(userLoaded.draft);
        setStorageWarning(userLoaded.storageWarning);
        setCollision({ source: 'guest', incoming: guestCandidate });
      } else if (guestCandidate && !userHasDraft) {
        setActiveScope(targetScope);
        const savedOk = persist(targetScope, guestCandidate);
        if (savedOk) {
          clearScopedDraft('guest');
        }
        setCollision(null);
      } else if (legacyUser && userHasDraft) {
        setActiveScope(targetScope);
        setDraft(userLoaded.draft);
        setStorageWarning(userLoaded.storageWarning);
        setCollision({ source: 'legacy', incoming: legacyUser });
      } else if (legacyUser && !userHasDraft) {
        setActiveScope(targetScope);
        const savedOk = persist(targetScope, legacyUser);
        if (savedOk) {
          clearLegacyDraft();
        }
        setCollision(null);
      } else {
        setActiveScope(targetScope);
        setDraft(userLoaded.draft);
        setStorageWarning(userLoaded.storageWarning);
        setCollision(null);
      }
      setReconciledOuting(null);
    }
  }, [status, account, activeScope, persist]);

  const resolveCollision = useCallback(
    (choice: 'keep_current' | 'use_incoming') => {
      if (!collision) return;
      if (choice === 'use_incoming') {
        const ok = persist(activeScope, collision.incoming);
        if (ok) {
          if (collision.source === 'guest') clearScopedDraft('guest');
          else clearLegacyDraft();
        }
      } else {
        if (collision.source === 'guest') clearScopedDraft('guest');
        else clearLegacyDraft();
      }
      setCollision(null);
    },
    [collision, activeScope, persist],
  );

  const addChoice = useCallback(
    (item: CatalogItem): AddChoiceResult => {
      if (savingRef.current) {
        return { ok: false, reason: 'busy' };
      }
      const normalizedId = item.id.toLowerCase();
      if (draft.items.some((x) => x.catalogItemId === normalizedId)) {
        return { ok: false, reason: 'duplicate' };
      }
      if (draft.items.length >= 5) {
        return { ok: false, reason: 'limit' };
      }
      const next: LocalOutingDraft = {
        ...draft,
        items: [
          ...draft.items,
          {
            catalogItemId: normalizedId,
            note: null,
            preview: {
              id: item.id,
              kind: item.kind,
              title: item.title,
              summary: item.summary,
              areaCode: item.areaCode,
              imageUrl: item.images[0]?.url ?? null,
              priceLabel: formatPriceLabel(item.price),
              scheduleLabel: formatScheduleLabel(item.schedule),
            },
          },
        ],
      };
      persist(activeScope, next);
      return { ok: true };
    },
    [draft, activeScope, persist],
  );

  const removeChoice = useCallback(
    (catalogItemId: string) => {
      if (savingRef.current) return;
      const normalizedId = catalogItemId.toLowerCase();
      persist(activeScope, {
        ...draft,
        items: draft.items.filter((x) => x.catalogItemId !== normalizedId),
      });
    },
    [draft, activeScope, persist],
  );

  const moveChoice = useCallback(
    (index: number, direction: -1 | 1) => {
      if (savingRef.current) return;
      const target = index + direction;
      if (target < 0 || target >= draft.items.length) return;
      const nextItems = [...draft.items];
      const [moved] = nextItems.splice(index, 1);
      if (!moved) return;
      nextItems.splice(target, 0, moved);
      persist(activeScope, { ...draft, items: nextItems });
    },
    [draft, activeScope, persist],
  );

  const updateNote = useCallback(
    (catalogItemId: string, note: string) => {
      if (savingRef.current) return;
      const normalizedId = catalogItemId.toLowerCase();
      persist(activeScope, {
        ...draft,
        items: draft.items.map((x) =>
          x.catalogItemId === normalizedId
            ? { ...x, note: note.slice(0, 500) }
            : x,
        ),
      });
    },
    [draft, activeScope, persist],
  );

  const setTitle = useCallback(
    (title: string) => {
      if (savingRef.current) return;
      persist(activeScope, { ...draft, title: title.slice(0, 120) });
    },
    [draft, activeScope, persist],
  );

  const setProposedTime = useCallback(
    (proposedTime: string | null) => {
      if (savingRef.current) return;
      persist(activeScope, { ...draft, proposedTime });
    },
    [draft, activeScope, persist],
  );

  const resetDraft = useCallback(() => {
    if (savingRef.current) return;
    const empty = createEmptyLocalDraft();
    persist(activeScope, empty);
    setSaveError(null);
    setReconciledOuting(null);
  }, [activeScope, persist]);

  const saveDraftToAccount =
    useCallback(async (): Promise<SaveDraftOutcome> => {
      if (savingRef.current) return { kind: 'error' };
      setSaveError(null);
      setReconciledOuting(null);

      const expectedAccountId = account?.id;
      if (!expectedAccountId || account?.role !== 'traveler') {
        setSaveError('Vui lòng đăng nhập tài khoản Traveler để lưu kèo.');
        return { kind: 'error' };
      }

      // Lock immediately BEFORE preflight so no edits occur while verifying session
      savingRef.current = true;
      setSaving(true);
      const draftSnapshot = draft;
      const scopeSnapshot = activeScope;
      const submitRevision = draftRevisionRef.current;

      try {
        const liveCheck = await verifyCurrentAccount();
        if (!liveCheck.ok) {
          setSaveError(
            liveCheck.reason === 'guest'
              ? 'Phiên đăng nhập đã hết hạn hoặc đã đăng xuất ở tab khác. Nháp của bạn vẫn được giữ riêng an toàn; hãy đăng nhập lại để lưu.'
              : 'Không thể xác minh phiên đăng nhập hiện tại. Nháp của bạn vẫn được giữ nguyên để thử lại.',
          );
          return { kind: 'error' };
        }
        if (liveCheck.account.id !== expectedAccountId) {
          setSaveError(
            'Tài khoản đăng nhập vừa thay đổi ở tab khác. Nháp của tài khoản trước được giữ riêng an toàn và không bị lưu nhầm sang tài khoản mới.',
          );
          return { kind: 'error' };
        }

        const currentWrite = toOutingWrite(draftSnapshot);
        const existingPending = draftSnapshot.pendingCreate;

        if (
          existingPending &&
          !isSameOutingWrite(existingPending.outing, currentWrite)
        ) {
          const reconciled = await createOuting(
            existingPending,
            expectedAccountId,
          );
          saveScopedDraft(scopeSnapshot, {
            ...draftSnapshot,
            pendingCreate: null,
          });
          if (
            latestScopeRef.current !== scopeSnapshot ||
            draftRevisionRef.current !== submitRevision
          ) {
            return { kind: 'stale' };
          }
          setDraft({ ...draftSnapshot, pendingCreate: null });
          setReconciledOuting(reconciled.outing);
          setSaveError(
            `Lần lưu trước đó ("${reconciled.outing.title}") đã được tạo trên tài khoản. Các chỉnh sửa mới hiện tại vẫn được giữ trong nháp bên dưới; bạn có thể mở kèo cũ hoặc bấm Lưu lại để tạo kèo mới.`,
          );
          return { kind: 'reconciled_old', oldOuting: reconciled.outing };
        }

        const payload: OutingCreate = existingPending ?? {
          clientRequestId: crypto.randomUUID(),
          outing: currentWrite,
        };

        if (!existingPending) {
          saveScopedDraft(scopeSnapshot, {
            ...draftSnapshot,
            pendingCreate: payload,
          });
          if (latestScopeRef.current === scopeSnapshot) {
            setDraft({ ...draftSnapshot, pendingCreate: payload });
          }
        }

        const result = await createOuting(payload, expectedAccountId);
        const empty = createEmptyLocalDraft();
        saveScopedDraft(scopeSnapshot, empty);
        if (
          latestScopeRef.current !== scopeSnapshot ||
          draftRevisionRef.current !== submitRevision
        ) {
          return { kind: 'stale' };
        }
        setDraft(empty);
        return { kind: 'saved', outing: result.outing };
      } catch (err: unknown) {
        if (err instanceof ApiRequestError) {
          if (err.code === 'ACCOUNT_CONTEXT_CHANGED') {
            // Keep draft & pendingCreate intact in expectedAccountId's scope; refresh live session
            void verifyCurrentAccount();
            if (latestScopeRef.current === scopeSnapshot) {
              setSaveError(
                'Tài khoản đăng nhập trên trình duyệt vừa thay đổi. Nháp và yêu cầu lưu vẫn được giữ riêng cho tài khoản trước, không lưu nhầm sang tài khoản hiện tại.',
              );
            }
            return { kind: 'error' };
          }
          if (err.code === 'OUTING_REMOVED' || err.status === 410) {
            const cleared = { ...draftSnapshot, pendingCreate: null };
            saveScopedDraft(scopeSnapshot, cleared);
            if (latestScopeRef.current === scopeSnapshot) {
              setDraft(cleared);
              setSaveError(
                'Kèo trước đó đã bị xóa nên không thể khôi phục bằng yêu cầu cũ. Bạn có thể bấm Lưu lại để tạo kèo mới.',
              );
            }
            return { kind: 'error' };
          }
          if (err.code === 'IDEMPOTENCY_CONFLICT') {
            if (latestScopeRef.current === scopeSnapshot) {
              setSaveError(
                'Phát hiện xung đột với lần gửi trước đó. Vui lòng kiểm tra danh sách kèo của bạn trước khi lưu lại.',
              );
            }
            return { kind: 'error' };
          }
          if (err.code === 'CATALOG_UNAVAILABLE') {
            const cleared = { ...draftSnapshot, pendingCreate: null };
            saveScopedDraft(scopeSnapshot, cleared);
            if (latestScopeRef.current === scopeSnapshot) {
              setDraft(cleared);
              setSaveError(
                'Một hoặc nhiều địa điểm trong nháp hiện không còn công khai. Vui lòng xóa mục không khả dụng trước khi lưu.',
              );
            }
            return { kind: 'error' };
          }
          if (err.status === 401 || err.code === 'UNAUTHENTICATED') {
            if (latestScopeRef.current === scopeSnapshot) {
              setSaveError(
                'Phiên đăng nhập đã hết hạn. Nháp của bạn vẫn được giữ riêng an toàn; hãy đăng nhập lại để lưu.',
              );
            }
            return { kind: 'error' };
          }
          if (latestScopeRef.current === scopeSnapshot) {
            setSaveError(
              err.serverMessage ??
                'Không thể lưu kèo lên tài khoản. Nháp của bạn vẫn được giữ nguyên.',
            );
          }
          return { kind: 'error' };
        }
        if (latestScopeRef.current === scopeSnapshot) {
          setSaveError(
            'Mất kết nối máy chủ. Nháp của bạn vẫn được giữ an toàn để thử lại.',
          );
        }
        return { kind: 'error' };
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    }, [account?.id, account?.role, draft, activeScope, verifyCurrentAccount]);

  return (
    <LocalOutingDraftContext.Provider
      value={{
        draft,
        activeScope,
        storageWarning,
        saving,
        saveError,
        reconciledOuting,
        collision,
        addChoice,
        removeChoice,
        moveChoice,
        updateNote,
        setTitle,
        setProposedTime,
        resetDraft,
        resolveCollision,
        saveDraftToAccount,
        clearSaveError: () => setSaveError(null),
      }}
    >
      {children}
    </LocalOutingDraftContext.Provider>
  );
}

export function useLocalOutingDraft() {
  const ctx = useContext(LocalOutingDraftContext);
  if (!ctx) {
    throw new Error(
      'useLocalOutingDraft must be used inside LocalOutingDraftProvider',
    );
  }
  return ctx;
}
