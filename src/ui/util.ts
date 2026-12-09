// Small browser helpers shared by the screens.

/** crypto.randomUUID only exists in secure contexts (https or localhost), so keep a fallback. */
export function uid(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const nowIso = () => new Date().toISOString();

const p2 = (n: number) => String(n).padStart(2, '0');

/** ISO string -> value for <input type="datetime-local"> in the user's local time. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** <input type="datetime-local"> value -> ISO string, or '' if invalid. */
export function fromLocalInput(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

/** "" -> null, "1.25" -> 1.25, anything else -> 'invalid'. */
export function parseOptNumber(s: string): number | null | 'invalid' {
  if (s.trim() === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : 'invalid';
}

export const pct = (x: number, total: number) => (total === 0 ? '-' : `${Math.round(x * 100)}%`);

/** Save text as a file through the browser's normal download. */
export function download(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const readFileText = (file: File): Promise<string> => file.text();

/**
 * Shrink a picked image to at most `maxSide` pixels on its longest side and store it as JPEG.
 * Phone screenshots can be several MB; this keeps the journal and backup files small.
 */
export async function fileToDataUrl(file: File, maxSide = 1600): Promise<{ dataUrl: string; mime: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot process images.');
    ctx.drawImage(img, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), mime: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}
