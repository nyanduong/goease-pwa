import { useState } from 'react';
import { VoucherScan } from './voucher-scan';
import { ApiRequestError } from '../../../shared/api/client';
import { rewardsApi } from '../api/rewards-api';
import { button, Field, Group, outcomeLabels } from './reward-ui';
export function RedeemCounter({
  account,
  venueId,
  refresh,
}: {
  account: string;
  venueId: string;
  refresh: () => void;
}) {
  const [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const [checked, setChecked] = useState<{
    title: string;
    benefit: string;
    venue: string;
  } | null>(null);
  const [operation, setOperation] = useState('');
  const receiptKey = `goease.w3.receipt.${account}.${venueId}`;
  const [pending, setPending] = useState(() => {
    try {
      return sessionStorage.getItem(receiptKey) ?? '';
    } catch {
      return '';
    }
  });
  function remember(key: string) {
    setPending(key);
    try {
      if (key) sessionStorage.setItem(receiptKey, key);
      else sessionStorage.removeItem(receiptKey);
    } catch {
      /* In-memory retry remains available. */
    }
  }
  async function lookup() {
    setBusy(true);
    try {
      const result = await rewardsApi.receipt(venueId, pending);
      setMessage(outcomeLabels[result.outcome]);
      remember('');
      setChecked(null);
      setCode('');
      refresh();
    } catch (e) {
      setMessage(
        e instanceof ApiRequestError && e.status === 404
          ? 'Máy chủ chưa ghi nhận lần này. Có thể kiểm tra lại hoặc nhập lại mã.'
          : 'Chưa xác nhận — vui lòng tra lại kết quả.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function check() {
    setBusy(true);
    setMessage('');
    try {
      setChecked(await rewardsApi.check(account, venueId, code));
      setOperation(crypto.randomUUID());
    } catch (e) {
      setMessage(
        e instanceof ApiRequestError
          ? e.message
          : 'Chưa kiểm tra được mã. Vui lòng thử lại.',
      );
    } finally {
      setBusy(false);
    }
  }
  async function redeem() {
    setBusy(true);
    setMessage('');
    remember(operation);
    try {
      const result = await rewardsApi.redeem(account, venueId, code, operation);
      setMessage(outcomeLabels[result.outcome]);
      remember('');
      setChecked(null);
      setCode('');
      refresh();
    } catch (e) {
      setMessage(
        e instanceof ApiRequestError && e.status < 500
          ? e.message
          : 'Chưa xác nhận — kiểm tra lại bằng nút xác nhận bên dưới.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Group title="Xác minh mã">
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
        }}
      >
        <VoucherScan
          disabled={busy || !!checked}
          onCode={(value) => {
            setCode(value);
            setMessage('');
          }}
        />
        <Field
          label="Mã voucher"
          value={code}
          disabled={busy}
          autoComplete="off"
          pattern="[A-Fa-f0-9]{16}"
          maxLength={16}
          onChange={(e) => {
            setCode(e.target.value.trim().toUpperCase());
            setChecked(null);
            setMessage('');
          }}
        />
        {!checked && (
          <button className={button} disabled={busy}>
            Kiểm tra mã
          </button>
        )}
      </form>
      {checked && (
        <div className="grid gap-2 rounded-field bg-selection-soft p-4">
          <strong>{checked.title}</strong>
          <p>
            {checked.benefit} · {checked.venue}
          </p>
          <button
            className={button}
            disabled={busy}
            onClick={() => void redeem()}
          >
            Xác nhận sử dụng
          </button>
        </div>
      )}
      {pending && (
        <button
          className="return-link w-fit"
          disabled={busy}
          onClick={() => void lookup()}
        >
          Tra kết quả lần vừa xác nhận
        </button>
      )}
      {message && <p role="status">{message}</p>}
    </Group>
  );
}
