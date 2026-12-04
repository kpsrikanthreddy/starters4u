import React, { useEffect, useRef, useState } from 'react';

type Props = {
  value: string;
  onChange: (url: string) => void;
  onBusy: (busy: boolean) => void;
  adminFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  disabled?: boolean;
  kind?: 'menu' | 'branding';
};

// Browser decoding supports JPEG, PNG, WebP, GIF, BMP, AVIF and other supported raster formats.
// Normalize to a bounded JPEG before sending it to the server.
async function compress(file: File): Promise<string> {
  if (file.size > 1000000) throw new Error('Maximum image size is 1 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Invalid image.');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing is unavailable.');
    let scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const result = canvas.toDataURL('image/jpeg', quality);
        if (result.startsWith('data:image/jpeg;base64,') && result.length <= 600000) return result;
      }
      scale *= 0.75;
    }
    throw new Error('Unable to compress this image.');
  } finally { URL.revokeObjectURL(url); }
}

export function ImageUploadField({ value, onChange, onBusy, adminFetch, disabled, kind = 'menu' }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; abort.current?.abort(); onBusy(false); }; }, []);
  async function upload(file: File) {
    setBusy(true); onBusy(true); setError('');
    const controller = new AbortController(); abort.current = controller;
    try {
      const image = await compress(file);
      if (controller.signal.aborted) return;
      const res = await adminFetch('/api/admin/images/upload', { method: 'POST', body: JSON.stringify({ image, kind }), signal: controller.signal });
      const data = await res.json();
      if (!res.ok || typeof data.url !== 'string') throw new Error(data.error || 'Image upload failed.');
      if (mounted.current) onChange(data.url);
    } catch (err) {
      if (mounted.current && !controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally { if (mounted.current) { setBusy(false); onBusy(false); } }
  }
  return <div className="space-y-2">
    <label className="block font-bold">Image URL or Upload Image</label>
    <input type="url" value={value} onChange={e => onChange(e.target.value)} disabled={disabled || busy} placeholder="https://..." className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-800" />
    <div className="flex items-center gap-2 flex-wrap">
    <button type="button" disabled={disabled || busy} onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50">{busy ? 'Uploading...' : 'Upload Image'}</button>
    <span className="text-xs text-slate-500">Max 1 MB</span>
    <input ref={fileInput} aria-label="Upload image" type="file" accept="image/*,.heic,.heif,.avif,.tiff" disabled={disabled || busy} className="hidden" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file); }} />
    </div>
    {busy && <p role="status">Uploading image...</p>}
    {error && <p role="alert" className="text-rose-600">{error} If the format is unsupported, convert to JPEG or PNG.</p>}
    {value && <img src={value} alt="Image preview" className="max-h-24 max-w-full rounded-lg object-contain" />}
  </div>;
}
