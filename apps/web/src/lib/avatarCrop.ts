/**
 * The maths of the profile picture cropper. The picture sits in a square window of `view` pixels; it always covers the
 * window completely (no empty corners), `zoom` 1 is the smallest it can be, and `ox`/`oy` say where its top-left corner
 * is relative to the window (zero or negative).
 */
export interface CropState {
  zoom: number;
  ox: number;
  oy: number;
}

export const MAX_ZOOM = 5;

/** Pixels per image pixel when the picture just covers the window. */
export const baseScale = (iw: number, ih: number, view: number) => view / Math.min(iw, ih);

/** Keeps the picture covering the window. */
export function clampCrop(c: CropState, iw: number, ih: number, view: number): CropState {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, c.zoom));
  const s = baseScale(iw, ih, view) * zoom;
  return {
    zoom,
    ox: Math.min(0, Math.max(view - iw * s, c.ox)),
    oy: Math.min(0, Math.max(view - ih * s, c.oy)),
  };
}

/** Where the window starts: the picture covering it, centred. */
export function initialCrop(iw: number, ih: number, view: number, focusY = 0.5): CropState {
  const s = baseScale(iw, ih, view);
  return clampCrop({ zoom: 1, ox: (view - iw * s) / 2, oy: (view - ih * s) * focusY }, iw, ih, view);
}

/** Changes the zoom while keeping the point under the middle of the window (or `at`) where it is. */
export function zoomCrop(
  c: CropState,
  zoom: number,
  iw: number,
  ih: number,
  view: number,
  at: { x: number; y: number } = { x: view / 2, y: view / 2 },
): CropState {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const k = z / c.zoom;
  return clampCrop({ zoom: z, ox: at.x - (at.x - c.ox) * k, oy: at.y - (at.y - c.oy) * k }, iw, ih, view);
}

/** The part of the original picture inside the window, in the picture's own pixels. */
export function sourceRect(c: CropState, iw: number, ih: number, view: number) {
  const s = baseScale(iw, ih, view) * c.zoom;
  return { sx: -c.ox / s, sy: -c.oy / s, sw: view / s, sh: view / s };
}
