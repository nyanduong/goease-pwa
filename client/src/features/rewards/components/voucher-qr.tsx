import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
export function VoucherQr({ code }: { code: string }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(code, { width: 180, margin: 4, errorCorrectionLevel: 'M' })
      .then((src) => {
        if (active) setImage(src);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [code]);
  return image ? (
    <img
      src={image}
      width={180}
      height={180}
      alt="Mã QR voucher để nhân viên quét"
    />
  ) : null;
}
