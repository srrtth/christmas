import React, { useRef, useState } from 'react';
import { processGuestPhoto } from '../utils/photo';

function formatKb(bytes) {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function PhotoUploader({
  onUpload,
  busy,
  initialLabel = 'Save photo and enter',
  onToast,
  tone = 'light', // 'light' (inside #F4F6F3 panel) | 'dark'
}) {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [processing, setProcessing] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');

  const isLight = tone === 'light';

  async function handleFileSelected(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    setProcessing(true);
    try {
      const processed = await processGuestPhoto(file);
      setPreview(processed);
    } catch (err) {
      const msg = err?.message || 'Could not load that photo. Try another.';
      setError(msg);
      onToast?.({ type: 'error', message: msg });
    } finally {
      setProcessing(false);
    }
  }

  async function handleSubmit() {
    if (!preview) {
      setError('Pick a photo first.');
      return;
    }
    setError('');
    await onUpload(preview);
  }

  return (
    <div className="space-y-5">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={handleFileSelected}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        className="hidden"
        onChange={handleFileSelected}
      />

      <div
        className={`flex flex-col items-center gap-4 border px-5 py-6 text-center ${
          isLight
            ? 'border-bottle/20 bg-ivoryTint text-bottle'
            : 'border-white/25 bg-bottleDark text-white'
        }`}
        style={{ borderRadius: '2px' }}
      >
        {preview ? (
          <img
            src={preview.dataUrl}
            alt="Preview"
            className="h-32 w-32 border border-emeraldLux object-cover"
            style={{ borderRadius: '2px' }}
          />
        ) : (
          <div
            className={`flex h-28 w-28 items-center justify-center border text-xs font-light ${
              isLight
                ? 'border-bottle/20 text-bottle/50'
                : 'border-white/20 text-white/55'
            }`}
            style={{ borderRadius: '2px' }}
          >
            Portrait
          </div>
        )}

        {preview ? (
          <div className={`space-y-1 text-xs ${isLight ? 'text-bottle/75' : 'text-white/80'}`}>
            <div className="font-medium text-emeraldLux">
              {preview.width} × {preview.height} · {formatKb(preview.sizeBytes)}
            </div>
            <div className={`font-light ${isLight ? 'text-bottle/60' : 'text-white/60'}`}>
              Compressed and location stripped
              {preview.wasHeic ? ' · HEIC converted' : ''}
            </div>
          </div>
        ) : (
          <p className={`max-w-xs text-xs font-light leading-relaxed ${isLight ? 'text-bottle/70' : 'text-white/75'}`}>
            Take a selfie or pick one from your gallery. iPhone HEIC converts automatically.
          </p>
        )}

        <div className="grid w-full grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={processing || busy}
            onClick={() => cameraInputRef.current?.click()}
            className={`py-2.5 text-sm font-normal transition-colors disabled:opacity-45 ${
              isLight
                ? 'border border-bottle/30 text-bottle hover:border-bottle'
                : 'border border-white/35 text-white hover:border-white'
            }`}
            style={{ borderRadius: '2px' }}
          >
            Camera
          </button>
          <button
            type="button"
            disabled={processing || busy}
            onClick={() => galleryInputRef.current?.click()}
            className={`py-2.5 text-sm font-normal transition-colors disabled:opacity-45 ${
              isLight
                ? 'border border-bottle/30 text-bottle hover:border-bottle'
                : 'border border-white/35 text-white hover:border-white'
            }`}
            style={{ borderRadius: '2px' }}
          >
            Gallery
          </button>
        </div>
      </div>

      {processing && (
        <p className={`text-center text-xs ${isLight ? 'text-emeraldLux' : 'text-white/80'}`}>
          Compressing photo…
        </p>
      )}

      {error && (
        <div
          className={`border-l-2 border-crimson px-3 py-2 text-xs ${
            isLight ? 'bg-crimson/10 text-bottle' : 'bg-crimson/20 text-white'
          }`}
        >
          {error}
        </div>
      )}

      <button
        type="button"
        disabled={!preview || processing || busy}
        onClick={handleSubmit}
        className="btn-primary w-full"
      >
        {busy ? 'Uploading…' : initialLabel}
      </button>
    </div>
  );
}
