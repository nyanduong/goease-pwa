import type { InputHTMLAttributes, ReactNode } from 'react';
export const panel =
  'rounded-card border border-divider bg-surface p-5 md:p-6 grid content-start gap-4';
export const button = 'action-button w-fit disabled:opacity-50';
export const field =
  'min-h-11 min-w-0 w-full rounded-field border border-control-border bg-surface px-3 py-2 text-ink';
export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="grid gap-1 text-sm font-semibold">
      {label}
      <input required className={field} {...props} />
    </label>
  );
}
export function LoadState({
  error,
  retry,
}: {
  error: string;
  retry: () => void;
}) {
  return error ? (
    <div role="alert">
      {error}{' '}
      <button className="return-link" onClick={retry}>
        Thử lại
      </button>
    </div>
  ) : (
    <p role="status">Đang tải…</p>
  );
}
export function Group({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={panel}>
      <h2 className="text-section">{title}</h2>
      {children}
    </section>
  );
}
export const displayDate = (date: string) =>
  new Date(date).toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
export const voucherLabels = {
  issued: 'Sẵn sàng sử dụng',
  redeemed: 'Đã sử dụng',
  expired: 'Đã hết hạn',
  void: 'Đã ngừng hiệu lực',
};
export const outcomeLabels = {
  redeemed: 'Đã xác nhận sử dụng',
  already_used: 'Mã đã sử dụng',
  unavailable: 'Mã không hợp lệ tại điểm này',
  expired: 'Mã đã hết hạn',
  void: 'Mã đã ngừng hiệu lực',
};
