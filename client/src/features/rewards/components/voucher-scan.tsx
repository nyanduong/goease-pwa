import { useState } from 'react';
export function VoucherScan({
  onCode,
  disabled,
}: {
  onCode: (code: string) => void;
  disabled: boolean;
}) {
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  async function scan(file: File) {
    setMessage('');
    setBusy(true);
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error();
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas'),
          ratio = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error();
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const { default: decode } = await import('jsqr');
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = decode(pixels.data, pixels.width, pixels.height);
        if (!result || !/^[A-F0-9]{16}$/.test(result.data)) throw new Error();
        onCode(result.data);
        setMessage('Đã đọc mã. Bấm Kiểm tra mã để xem quyền lợi.');
      } finally {
        bitmap.close();
      }
    } catch {
      setMessage('Chưa đọc được QR. Chụp lại hoặc nhập mã bên dưới.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-semibold">
        Chụp hoặc chọn ảnh QR
        <input
          className="max-w-full"
          type="file"
          accept="image/*"
          capture="environment"
          disabled={disabled || busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void scan(f);
          }}
        />
      </label>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
