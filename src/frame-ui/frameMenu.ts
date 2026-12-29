import type { DesignFrameSettings, FrameKind } from './settings.ts';

// Older projects retain their rendering keys. The picker only exposes the parent category.
export type BorderStyle = 'white' | 'gallery' | 'instant';
export type InfoBar = 'exif-bar' | 'split-signature';
export type MenuFrame = 'none' | BorderStyle | InfoBar | 'blurred-print' | 'vertical-band' | 'magazine';

export function isBorder(frame: FrameKind): frame is BorderStyle {
  return frame === 'white' || frame === 'gallery' || frame === 'instant';
}

export function isInfoBar(frame: FrameKind): frame is InfoBar {
  return frame === 'exif-bar' || frame === 'split-signature';
}

export function frameTitle(edit: DesignFrameSettings, fallback: string): string {
  if (isBorder(edit.frame)) return '테두리';
  if (isInfoBar(edit.frame)) return '정보 바';
  return edit.frame === 'blurred-print' ? '흐린 배경' : fallback;
}
