import { randomUUID } from 'node:crypto';
import {
  outingInvitationEnsureSchema,
  outingInvitationExpirySchema,
  type OutingShare,
} from '@goease/contracts';
import type { discoveryCatalog } from '../../discovery/index.js';
import type { OutingsRepository } from '../repositories/outings.repository.js';
import {
  checkOutingVersion,
  OutingError,
  outingNotFound,
} from '../rules/outings.rules.js';
import {
  hashOutingValue,
  invitationToken,
} from '../security/share-token.security.js';
import type { OutingActor } from '../types/outings.types.js';
import {
  outingId,
  parseOutingInput,
} from '../validations/outings.validation.js';

function invalidExpiry(): never {
  throw new OutingError(
    400,
    'INVALID_INPUT',
    'Chọn thời điểm hết hạn trong tương lai.',
  );
}
function keyUnavailable(): never {
  throw new OutingError(
    503,
    'INVITATION_KEY_UNAVAILABLE',
    'Tạm thời chưa thể lấy đường dẫn lời mời.',
  );
}
function invitation(share: OutingShare, token: string) {
  return { share, token, sharePath: `/chia-se/loi-moi#${token}` };
}

export function outingInvitationService(
  repository: OutingsRepository,
  catalog: ReturnType<typeof discoveryCatalog>,
  key?: Buffer,
) {
  async function owned(repo: OutingsRepository, owner: string, id: string) {
    const record = await repo.get(owner, id);
    if (!record || record.deletedAt) outingNotFound();
    return record;
  }
  return {
    async status(owner: string, idInput: unknown) {
      const id = outingId(idInput);
      return repository.transaction(async (repo) => {
        await owned(repo, owner, id);
        const slot = await repo.invitationSlot(id);
        return {
          activeShare: slot?.share.status === 'active' ? slot.share : null,
        };
      }, true);
    },
    async ensure(idInput: unknown, input: unknown, actor: OutingActor) {
      const id = outingId(idInput);
      const data = parseOutingInput(outingInvitationEnsureSchema, input);
      const record = await owned(repository, actor.id, id);
      checkOutingVersion(record.version, data.version);
      if (record.status !== 'ready' || !record.items.length)
        throw new OutingError(
          409,
          'OUTING_INCOMPLETE',
          'Hãy lưu kèo hoàn chỉnh trước khi rủ bạn.',
        );
      if (!key) keyUnavailable();
      if (data.expiresAt && Date.parse(data.expiresAt) <= Date.now())
        invalidExpiry();
      const available = await catalog.publicItems(
        record.items.map((item) => item.catalogItemId),
      );
      return repository.transaction(async (repo) => {
        if (!(await repo.lock(actor.id, id))) outingNotFound();
        const current = await owned(repo, actor.id, id);
        checkOutingVersion(current.version, data.version);
        const slot = await repo.invitationSlot(id);
        if (slot?.share.status === 'active') {
          const token = invitationToken(key, slot.share.id);
          if (hashOutingValue(token) !== slot.hash) keyUnavailable();
          return invitation(slot.share, token);
        }
        if (available.length !== record.items.length)
          throw new OutingError(
            409,
            'CATALOG_UNAVAILABLE',
            'Có lựa chọn không còn công khai. Hãy cập nhật kèo trước khi rủ bạn.',
          );
        if (slot) await repo.revokeShare(id, slot.share.id);
        const shareId = randomUUID();
        const token = invitationToken(key, shareId);
        const share = await repo.insertInvitation(
          id,
          shareId,
          hashOutingValue(token),
          current.version,
          data.expiresAt,
        );
        if (!share) invalidExpiry();
        await repo.audit(
          id,
          actor,
          'share_created',
          'Chủ kèo bật lời mời xem kế hoạch mới nhất đã lưu.',
          shareId,
        );
        return invitation(share, token);
      });
    },
    async changeExpiry(
      idInput: unknown,
      shareInput: unknown,
      input: unknown,
      actor: OutingActor,
    ) {
      const id = outingId(idInput),
        shareId = outingId(shareInput);
      const { expiresAt } = parseOutingInput(
        outingInvitationExpirySchema,
        input,
      );
      return repository.transaction(async (repo) => {
        if (!(await repo.lock(actor.id, id))) outingNotFound();
        await owned(repo, actor.id, id);
        if (Date.parse(expiresAt) <= Date.now()) invalidExpiry();
        const changed = await repo.changeInvitationExpiry(
          id,
          shareId,
          expiresAt,
        );
        if (!changed) outingNotFound();
        await repo.audit(
          id,
          actor,
          'share_expiry_updated',
          'Chủ kèo đổi thời hạn lời mời đang hoạt động.',
          shareId,
        );
        return changed;
      });
    },
  };
}
