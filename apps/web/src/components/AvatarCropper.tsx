import { useEffect, useRef, useState } from 'react';
import { Modal, btnGhost, btnPrimary } from './ui';
import { clampCrop, initialCrop, MAX_ZOOM, sourceRect, zoomCrop, type CropState } from '../lib/avatarCrop';
import { MAX_BYTES, TARGET } from '../lib/appearance';

const VIEW = 280; // the crop window, in pixels

/** Pan and zoom a picture inside a round window, then save the part you framed as a small square image. */
export function AvatarCropper({
  src,
  title,
  onCancel,
  onSave,
}: {
  src: string;
  title: string;
  onCancel(): void;
  onSave(blob: Blob): Promise<void>;
}) {
  const img = useRef<HTMLImageElement>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, ox: 0, oy: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; c: CropState } | null>(null);

  useEffect(() => {
    setNatural(null);
    setFailed(false);
  }, [src]);

  const loaded = () => {
    const el = img.current!;
    const n = { w: el.naturalWidth, h: el.naturalHeight };
    setNatural(n);
    setCrop(initialCrop(n.w, n.h, VIEW, 0.2)); // cards: faces tend to sit in the upper part
  };
  const move = (next: CropState) => natural && setCrop(clampCrop(next, natural.w, natural.h, VIEW));
  const scale = natural ? (VIEW / Math.min(natural.w, natural.h)) * crop.zoom : 1;

  const save = async () => {
    if (!natural || !img.current) return;
    setBusy(true);
    setError(null);
    try {
      const { sx, sy, sw, sh } = sourceRect(crop, natural.w, natural.h, VIEW);
      const t = TARGET.avatar;
      const canvas = document.createElement('canvas');
      canvas.width = t.w;
      canvas.height = t.h;
      canvas.getContext('2d')!.drawImage(img.current, sx, sy, sw, sh, 0, 0, t.w, t.h);
      let blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.9));
      if (!blob) blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
      if (!blob || blob.size > MAX_BYTES.avatar)
        throw new Error('That picture is too detailed. Zoom in on less.');
      await onSave(blob);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the picture.');
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onCancel}>
      <div className="flex flex-col items-center gap-4" data-testid="avatar-cropper">
        <p className="text-sm text-mute">
          Drag to move the picture and use the slider to zoom in on what you want.
        </p>
        <div
          className="relative touch-none select-none overflow-hidden rounded-xl bg-bg"
          style={{ width: VIEW, height: VIEW, cursor: natural ? 'grab' : 'default' }}
          data-testid="crop-window"
          onPointerDown={(e) => {
            if (!natural) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, c: crop };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) move({ ...d.c, ox: d.c.ox + e.clientX - d.x, oy: d.c.oy + e.clientY - d.y });
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(e) => {
            if (!natural) return;
            const r = e.currentTarget.getBoundingClientRect();
            setCrop(
              zoomCrop(crop, crop.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), natural.w, natural.h, VIEW, {
                x: e.clientX - r.left,
                y: e.clientY - r.top,
              }),
            );
          }}
        >
          <img
            ref={img}
            src={src}
            alt=""
            draggable={false}
            onLoad={loaded}
            onError={() => setFailed(true)}
            className="pointer-events-none absolute left-0 top-0 max-w-none origin-top-left"
            style={{
              width: natural?.w,
              height: natural?.h,
              transform: `translate(${crop.ox}px, ${crop.oy}px) scale(${scale})`,
              visibility: natural ? 'visible' : 'hidden',
            }}
          />
          {/* the round window: what is outside the circle is dimmed, because it will not be in the picture */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full"
            style={{ boxShadow: '0 0 0 999px rgba(0,0,0,0.55), inset 0 0 0 2px rgba(255,255,255,0.6)' }}
          />
          {!natural && !failed && (
            <div className="absolute inset-0 grid place-items-center text-sm text-mute">Loading…</div>
          )}
          {failed && (
            <div
              className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-pink"
              role="alert"
            >
              That picture could not be loaded. If it is a card, its art may not have been downloaded yet; try
              again in a moment.
            </div>
          )}
        </div>
        <label className="flex w-full max-w-xs items-center gap-3 text-sm text-mute">
          Zoom
          <input
            type="range"
            aria-label="Zoom"
            className="min-w-0 flex-1 accent-[var(--color-accent)]"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            disabled={!natural}
            onChange={(e) =>
              natural && setCrop(zoomCrop(crop, Number(e.target.value), natural.w, natural.h, VIEW))
            }
          />
        </label>
        {error && (
          <p className="text-sm text-pink" role="alert">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button className={btnGhost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button className={btnPrimary} onClick={() => void save()} disabled={!natural || busy}>
            {busy ? 'Saving…' : 'Use as my picture'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
