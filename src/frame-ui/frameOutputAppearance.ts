import { defaultMatteColor, isFrameOutputColor } from './output.ts';
import type { StoredFrameOutput } from './output.ts';

export type FrameOutputAppearance = { color: string; borderColor?: string };
const storageKey = 'photoframe-web-preview-frame-output-appearance';

export function createFrameOutputAppearance(storage: () => Pick<Storage, 'getItem' | 'setItem'>) {
  let unsavedAppearance: FrameOutputAppearance | undefined;

  function read(): FrameOutputAppearance {
    if (unsavedAppearance) return unsavedAppearance;
    try {
      const saved: unknown = JSON.parse(storage().getItem(storageKey) ?? 'null');
      if (saved && typeof saved === 'object' && 'color' in saved && isFrameOutputColor(saved.color)) {
        const color = saved.color.toLowerCase();
        if (!('borderColor' in saved)) return { color };
        if (isFrameOutputColor(saved.borderColor)) return { color, borderColor: saved.borderColor.toLowerCase() };
      }
    } catch { /* Use the default when storage is unavailable or unreadable. */ }
    return { color: defaultMatteColor };
  }

  function remember({ color, borderColor }: Pick<StoredFrameOutput, 'color' | 'borderColor'>) {
    if (color === undefined && borderColor === undefined) return;
    const appearance: FrameOutputAppearance = { color: color?.toLowerCase() ?? defaultMatteColor,
      ...(borderColor !== undefined && { borderColor: borderColor.toLowerCase() }) };
    try {
      storage().setItem(storageKey, JSON.stringify(appearance));
      unsavedAppearance = undefined;
    } catch { unsavedAppearance = appearance; }
  }

  return { read, remember };
}

export const frameOutputAppearance = createFrameOutputAppearance(() => localStorage);
