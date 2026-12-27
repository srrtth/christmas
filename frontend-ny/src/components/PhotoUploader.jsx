import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, Image as ImageIcon, RefreshCw, ShieldCheck } from 'lucide-react';
import { processGuestPhoto } from '../utils/photo';

function formatKb(bytes) {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function PhotoUploader({ onUpload, busy, initialLabel = 'Finish signup', onToast }) {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const [processing, setProcessing] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');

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
    <div className="space-y-4">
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

      <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-white/25 bg-black/35 p-5 text-center">
        {preview ? (
          <div className="relative">
            <img
              src={preview.dataUrl}
              alt="Preview"
              className="h-32 w-32 rounded-full border-2 border-mint object-cover shadow-glowGreen"
            />
            <span className="absolute bottom-1 right-1 rounded-full bg-evergreen p-1 text-mint">
              <CheckCircle2 className="h-5 w-5" />
            </span>
          </div>
        ) : (
          <div className="flex h-24 w-24 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/60">
            <Camera className="h-9 w-9" />
          </div>
        )}

        {preview ? (
          <div className="space-y-1 text-xs text-white/80">
            <div className="font-mono text-mint">
              {preview.width}×{preview.height} • {formatKb(preview.sizeBytes)}
            </div>
            <div className="flex items-center justify-center gap-1 text-[11px] text-white/60">
              <ShieldCheck className="h-3.5 w-3.5 text-mint" />
              Compressed &amp; location stripped
              {preview.wasHeic ? ' • HEIC converted' : ''}
            </div>
          </div>
        ) : (
          <p className="max-w-xs text-xs text-white/75">
            Take a selfie or pick one from your gallery. iPhone HEIC works automatically.
          </p>
        )}

        <div className="grid w-full grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={processing || busy}
            onClick={() => cameraInputRef.current?.click()}
            className="btn-ghost py-2.5 text-xs"
          >
            <Camera className="h-4 w-4 text-mint" />
            Camera
          </button>
          <button
            type="button"
            disabled={processing || busy}
            onClick={() => galleryInputRef.current?.click()}
            className="btn-ghost py-2.5 text-xs"
          >
            <ImageIcon className="h-4 w-4 text-red-300" />
            Gallery
          </button>
        </div>
      </div>

      {processing && (
        <div className="flex items-center justify-center gap-2 text-xs text-mint">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          Compressing photo…
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-red-400/50 bg-festiveRed/20 px-3.5 py-2.5 text-xs text-white">
          {error}
        </div>
      )}

      <button
        type="button"
        disabled={!preview || processing || busy}
        onClick={handleSubmit}
        className="btn-green w-full"
      >
        {busy ? (
          <>
            <RefreshCw className="h-4 w-4 animate-spin" />
            Uploading…
          </>
        ) : (
          initialLabel
        )}
      </button>
    </div>
  );
}
