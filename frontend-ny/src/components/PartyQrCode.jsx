import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function buildPartyJoinUrl(code) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/party?code=${encodeURIComponent(String(code || ''))}`;
}

export default function PartyQrCode({ code, size = 240, className = '' }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    if (!code) {
      setDataUrl('');
      return undefined;
    }
    let active = true;
    const url = buildPartyJoinUrl(code);
    QRCode.toDataURL(url, {
      width: size,
      margin: 2,
      color: {
        dark: '#06281F',
        light: '#F3F0E9',
      },
      errorCorrectionLevel: 'M',
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [code, size]);

  if (!dataUrl) {
    return (
      <div
        className={`flex items-center justify-center bg-softWhite text-xs text-bottle/60 ${className}`}
        style={{ width: size, height: size }}
      >
        Generating QR…
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={`QR code to join party with code ${code}`}
      width={size}
      height={size}
      className={`block bg-softWhite ${className}`}
    />
  );
}
