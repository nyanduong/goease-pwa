import { useState } from 'react';
import { VoucherQr } from './voucher-qr';
import { Link } from 'react-router';
import { TicketIcon, MapPinIcon } from '@phosphor-icons/react';
import { rewardsApi } from '../api/rewards-api';
import { useRewardData } from '../hooks/use-reward-data';
import {
  button,
  displayDate,
  LoadState,
  panel,
  voucherLabels,
} from './reward-ui';
export function OfferList({
  account,
  traveler,
}: {
  account?: string | undefined;
  traveler: boolean;
}) {
  const { data, error, retry } = useRewardData(rewardsApi.offers);
  const [busy, setBusy] = useState(''),
    [message, setMessage] = useState('');
  if (!data) return <LoadState error={error} retry={retry} />;
  async function claim(id: string) {
    if (!account) return;
    setBusy(id);
    setMessage('');
    try {
      await rewardsApi.claim(account, id);
      setMessage('Voucher đã có trong Quà của tôi.');
      retry();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Chưa xác nhận nhận voucher.',
      );
    } finally {
      setBusy('');
    }
  }
  return (
    <>
      {message && (
        <div role="status" className={panel}>
          {message}{' '}
          <Link className="return-link" to="/qua-cua-toi">
            Mở Quà của tôi
          </Link>
        </div>
      )}
      {!data.length && <p>Hiện chưa có ưu đãi đang phát hành.</p>}
      <div
        className={data.length > 1 ? 'grid gap-4 xl:grid-cols-2' : 'grid gap-4'}
      >
        {data.map((o) => (
          <article
            key={o.id}
            className="grid overflow-hidden rounded-card border border-divider bg-surface md:grid-cols-[minmax(0,3fr)_minmax(220px,2fr)]"
          >
            <div className="grid content-center gap-3 bg-selection-soft p-6 md:p-8">
              <span className="flex items-center gap-2 text-sm text-primary">
                <TicketIcon size={22} />
                {o.partner}
              </span>
              <h2 className="text-xl font-bold text-ink">{o.title}</h2>
              <p className="text-3xl font-extrabold text-primary">
                {o.benefit}
              </p>
              <p>{o.conditions}</p>
            </div>
            <div className="grid content-center gap-4 border-t border-dashed border-control-border p-6 md:border-t-0 md:border-l md:p-8">
              <div className="grid gap-1 text-sm">
                <p className="flex items-center gap-1">
                  <MapPinIcon />
                  {o.venue}
                </p>
                <p>Hạn dùng {displayDate(o.endsAt)}</p>
                <p>{o.remaining} lượt còn lại · 1 voucher/tài khoản</p>
              </div>
              {o.remaining === 0 ? (
                <p className="font-semibold text-warm-ink">Đã hết lượt nhận</p>
              ) : !account ? (
                <Link className={button} to="/dang-nhap?returnTo=%2Fuu-dai">
                  Đăng nhập để nhận
                </Link>
              ) : (
                traveler && (
                  <button
                    className={button}
                    disabled={!!busy}
                    onClick={() => void claim(o.id)}
                  >
                    {busy === o.id ? 'Đang nhận…' : 'Nhận voucher'}
                  </button>
                )
              )}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
export function Wallet() {
  const { data, error, retry } = useRewardData(rewardsApi.wallet);
  if (!data) return <LoadState error={error} retry={retry} />;
  if (!data.length)
    return (
      <div className={panel}>
        <p>Bạn chưa nhận voucher nào.</p>
        <Link className="return-link" to="/uu-dai">
          Tìm ưu đãi
        </Link>
      </div>
    );
  return (
    <div
      className={data.length > 1 ? 'grid gap-4 xl:grid-cols-2' : 'grid gap-4'}
    >
      {data.map((v) => (
        <article
          key={v.code}
          className="grid overflow-hidden rounded-card border border-divider bg-surface sm:grid-cols-[1fr_auto]"
        >
          <div className="grid content-center gap-3 p-6">
            <span className="flex items-center gap-2 text-sm font-semibold text-primary">
              <TicketIcon size={20} aria-hidden="true" />
              {voucherLabels[v.status]}
            </span>
            <h2 className="text-section">{v.title}</h2>
            <p className="text-xl font-bold text-primary">{v.benefit}</p>
            <p className="flex items-center gap-1">
              <MapPinIcon aria-hidden="true" />
              {v.venue}
            </p>
            <p>{v.conditions}</p>
            <p className="text-sm">Hạn dùng {displayDate(v.endsAt)}</p>
          </div>
          {v.status === 'issued' && (
            <div className="grid justify-items-center gap-2 border-t border-dashed border-control-border bg-selection-soft p-5 sm:border-t-0 sm:border-l">
              <p className="text-sm font-semibold">Mã dùng tại quầy</p>
              <VoucherQr code={v.code} />
              <strong className="font-mono tracking-widest">{v.code}</strong>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
