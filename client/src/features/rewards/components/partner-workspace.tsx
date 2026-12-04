import { useState } from 'react';
import type { RewardOffer } from '@goease/contracts';
import { rewardsApi } from '../api/rewards-api';
import { useRewardData } from '../hooks/use-reward-data';
import {
  button,
  displayDate,
  field,
  Group,
  LoadState,
  outcomeLabels,
  panel,
} from './reward-ui';
import {
  PartnerSetup,
  ProposalForm,
  ReviewAction,
  StaffInvite,
} from './partner-forms';
import { RedeemCounter } from './redeem-counter';
const states = {
  pending: 'Chờ duyệt',
  live: 'Đã phát hành',
  paused: 'Tạm dừng',
  superseded: 'Phiên bản cũ',
};
export function PartnerWorkspace({
  account,
  admin,
}: {
  account: string;
  admin: boolean;
}) {
  const { data, error, retry } = useRewardData(rewardsApi.workspace);
  const [selected, setSelected] = useState(''),
    [previous, setPrevious] = useState<RewardOffer | null>(null);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  async function save(path: string, body: unknown) {
    setMessage('');
    setBusy(true);
    try {
      await rewardsApi.change(account, path, body);
      setMessage('Đã ghi nhận thay đổi.');
      retry();
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không thể lưu.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (!data) return <LoadState error={error} retry={retry} />;
  const scope =
    data.assignments.find((a) => a.id === selected) ?? data.assignments[0];
  const manager = scope?.role === 'manager',
    offers = admin
      ? data.offers
      : data.offers.filter((o) => o.venueId === scope?.venueId);
  const history = data.history.filter((h) => h.venueId === scope?.venueId);
  return (
    <>
      {message && (
        <p role="status" className={panel}>
          {message}
        </p>
      )}
      {data.invitations.map((i) => (
        <div key={i.id} className={panel}>
          <strong>
            Lời mời {i.role === 'manager' ? 'quản lý' : 'nhân viên'} ·{' '}
            {i.partner} · {i.venue}
          </strong>
          <button
            className={button}
            disabled={busy}
            onClick={() => void save(`invitations/${i.id}/accept`, {})}
          >
            Chấp nhận lời mời
          </button>
        </div>
      ))}
      {!scope && !admin && !data.invitations.length && (
        <p>Tài khoản này chưa được mời vào điểm bán nào.</p>
      )}
      {scope && (
        <label className="grid min-w-0 w-full max-w-lg grid-cols-1 gap-1 font-semibold">
          Điểm làm việc
          <select
            className={field}
            value={scope.id}
            onChange={(e) => {
              setSelected(e.target.value);
              setPrevious(null);
              setMessage('');
            }}
          >
            {data.assignments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.partner} · {a.venue} ·{' '}
                {a.role === 'staff' ? 'Nhân viên' : 'Quản lý'}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="grid gap-5">
          {admin && <PartnerSetup save={save} busy={busy} />}
          {admin && (
            <Group title="Điểm bán đã xác minh">
              {data.partners.map((p) => (
                <div key={p.venueId} className="border-t border-divider pt-2">
                  <strong>
                    {p.partner} · {p.venue}
                  </strong>
                  <p className="text-sm">
                    {p.managerEmail
                      ? p.managerEmail +
                        ' · ' +
                        (p.managerActive
                          ? 'Đã nhận lời mời'
                          : 'Chờ nhận lời mời')
                      : 'Chưa có quản lý'}{' '}
                    · Hạn mức {p.quota} voucher
                  </p>
                </div>
              ))}
            </Group>
          )}
          {manager && scope && (
            <>
              <ProposalForm
                key={previous?.id ?? scope.id}
                previous={previous}
                done={() => setPrevious(null)}
                venueId={scope.venueId}
                save={save}
                busy={busy}
              />
              <StaffInvite save={save} busy={busy} venueId={scope.venueId} />
              <Group title="Nhân viên tại điểm">
                {data.staff
                  .filter((s) => s.venueId === scope.venueId)
                  .map((s) => (
                    <div
                      className="flex flex-wrap items-center justify-between gap-2"
                      key={s.id}
                    >
                      <span>
                        {s.email} ·{' '}
                        {s.status === 'invited' ? 'Đã mời' : 'Đang làm việc'}
                      </span>
                      <button
                        className="return-link"
                        disabled={busy}
                        onClick={() => void save(`staff/${s.id}/disable`, {})}
                      >
                        Dừng quyền
                      </button>
                    </div>
                  ))}
                {!data.staff.some((s) => s.venueId === scope.venueId) && (
                  <p>Chưa có nhân viên tại điểm.</p>
                )}
              </Group>
            </>
          )}
          {scope?.role === 'staff' && (
            <RedeemCounter
              key={scope.id}
              account={account}
              venueId={scope.venueId}
              refresh={retry}
            />
          )}
        </div>
        <div className="grid gap-4">
          {(admin || manager) && (
            <Group title={admin ? 'Duyệt ưu đãi' : 'Ưu đãi tại điểm'}>
              {!offers.length && <p>Chưa có đề xuất.</p>}
              {offers.map((o) => (
                <article
                  key={o.id}
                  className="grid gap-2 border-t border-divider pt-4"
                >
                  <p className="text-sm font-semibold text-primary">
                    {states[o.status]} · Phiên bản {o.version}
                  </p>
                  <h3 className="font-bold">{o.title}</h3>
                  <p>
                    {o.partner} · {o.venue}
                  </p>
                  <p>
                    {o.benefit} · {o.conditions}
                  </p>
                  <p className="text-sm">
                    Tài trợ bởi {o.sponsor} · Đã nhận {o.claimed}/{o.quota}
                  </p>
                  <p className="text-sm">
                    {displayDate(o.startsAt)} – {displayDate(o.endsAt)}
                  </p>
                  {admin ? (
                    <ReviewAction offer={o} busy={busy} save={save} />
                  ) : (
                    o.status !== 'superseded' && (
                      <button
                        className="return-link w-fit"
                        onClick={() => {
                          setPrevious(o);
                          window.scrollTo({ top: 0, behavior: 'instant' });
                        }}
                      >
                        Sửa điều khoản và gửi duyệt
                      </button>
                    )
                  )}
                </article>
              ))}
            </Group>
          )}
          {scope && (
            <Group title="Lịch sử xác minh">
              {!history.length && <p>Chưa ghi nhận lượt xác minh.</p>}
              {history.map((h, i) => (
                <div key={i} className="border-t border-divider pt-2">
                  <strong>{outcomeLabels[h.outcome]}</strong>
                  <p className="text-sm">
                    {displayDate(h.at)} · {h.venue} · {h.email}
                  </p>
                </div>
              ))}
            </Group>
          )}
        </div>
      </div>
    </>
  );
}
