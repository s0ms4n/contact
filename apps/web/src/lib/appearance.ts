import { create } from 'zustand';
import { api } from './api';

export type Kind = 'mat' | 'sleeve' | 'scene' | 'avatar';
/** The table look: what opponents see on the table. The profile picture is separate. */
export type LookKind = Exclude<Kind, 'avatar'>;
export const KINDS: LookKind[] = ['mat', 'sleeve', 'scene'];
export type Look = Record<Kind, number | null>;
export const NO_LOOK: Look = { mat: null, sleeve: null, scene: null, avatar: null };

/** Largest file the server accepts for each piece (bytes). Kept in step with apps/server/src/appearance.ts. */
export const MAX_BYTES: Record<Kind, number> = {
  mat: 1_500_000,
  sleeve: 500_000,
  scene: 500_000,
  avatar: 200_000,
};
/** The size each piece is shrunk to before upload. Cards are 63 x 88; a mat is a 16:9 table. */
export const TARGET: Record<Kind, { w: number; h: number; crop: boolean }> = {
  mat: { w: 1600, h: 900, crop: false },
  sleeve: { w: 252, h: 352, crop: true },
  scene: { w: 252, h: 352, crop: true },
  avatar: { w: 256, h: 256, crop: true },
};

/** Scales (w, h) down to fit inside (maxW, maxH), never up, keeping the shape. */
export function fitSize(w: number, h: number, maxW: number, maxH: number) {
  const k = Math.min(1, maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** The largest centred rectangle of a given shape (width / height) inside a w x h image. */
export function coverCrop(w: number, h: number, ratio: number) {
  const sw = w / h > ratio ? h * ratio : w;
  const sh = w / h > ratio ? h : w / ratio;
  return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
}

/** Shrinks (and for sleeves, crops) a picked image in the browser. Returns a WebP, or PNG where WebP is unsupported. */
export async function prepareImage(file: File, kind: Kind): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type))
    throw new Error('Choose a PNG, JPEG or WebP picture.');
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error('That picture could not be read.');
  });
  const t = TARGET[kind];
  const out = t.crop ? { w: t.w, h: t.h } : fitSize(bmp.width, bmp.height, t.w, t.h);
  const src = t.crop
    ? coverCrop(bmp.width, bmp.height, t.w / t.h)
    : { sx: 0, sy: 0, sw: bmp.width, sh: bmp.height };
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  let scale = 1;
  for (let attempt = 0; attempt < 5; attempt++) {
    canvas.width = Math.max(1, Math.round(out.w * scale));
    canvas.height = Math.max(1, Math.round(out.h * scale));
    ctx.drawImage(bmp, src.sx, src.sy, src.sw, src.sh, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.85));
    if (blob && blob.size <= MAX_BYTES[kind]) return blob;
    scale *= 0.7; // still too big: try smaller
  }
  throw new Error('That picture is too detailed to shrink enough. Try a simpler one.');
}

export const assetUrl = (username: string, kind: Kind, version: number) =>
  `/api/users/${encodeURIComponent(username)}/appearance/${kind}?v=${version}`;

export async function uploadAsset(kind: Kind, blob: Blob) {
  const r = await fetch(`/api/me/appearance/${kind}`, {
    method: 'PUT',
    headers: { 'content-type': blob.type || 'image/webp' },
    body: blob,
    credentials: 'same-origin',
  });
  if (!r.ok) {
    const e = (await r.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(e.message ?? e.error ?? 'Upload failed');
  }
  return (await r.json()) as { kind: Kind; version: number };
}
export const removeAsset = (kind: Kind) => api(`/api/me/appearance/${kind}`, { method: 'DELETE' });

interface LookStore {
  by: Record<string, Look>;
  load(username: string, force?: boolean): Promise<void>;
}
const inflight = new Map<string, Promise<void>>();
/** Every player's look, fetched once per player (and again after you change your own). */
export const useLook = create<LookStore>((set, get) => ({
  by: {},
  load(username, force = false) {
    if (!force && get().by[username]) return Promise.resolve();
    const key = `${username}:${force}`;
    const have = inflight.get(key);
    if (have) return have;
    const p = api<Look>(`/api/users/${encodeURIComponent(username)}/appearance`)
      .then((look) => set((s) => ({ by: { ...s.by, [username]: { ...NO_LOOK, ...look } } })))
      .catch(() => set((s) => ({ by: { ...s.by, [username]: NO_LOOK } })))
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  },
}));

/** The image URL for one piece of one player's look, or null if they have not set it. */
export function useLookUrl(username: string | undefined, kind: Kind): string | null {
  const v = useLook((s) => (username ? s.by[username]?.[kind] : null));
  return username && v ? assetUrl(username, kind, v) : null;
}
