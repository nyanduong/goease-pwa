import QRCode from 'qrcode';

/**
 * Generates a QR code data URL strictly on the client.
 * Never transmits the invitation URL or token to any external service.
 */
export async function generateInvitationQrDataUrl(
  url: string,
  size = 240,
): Promise<string> {
  return QRCode.toDataURL(url, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#202A46',
      light: '#FFFFFF',
    },
  });
}

/**
 * Generates a high-resolution PNG Blob of the QR code strictly on the client.
 */
export async function generateInvitationQrPngBlob(
  url: string,
  size = 512,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await QRCode.toCanvas(canvas, url, {
    width: size,
    margin: 3,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#202A46',
      light: '#FFFFFF',
    },
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Không thể xuất ảnh mã QR.'));
      }
    }, 'image/png');
  });
}
