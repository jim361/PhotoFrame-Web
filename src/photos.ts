import type { CaptureMetadata } from './captureMetadata';
import type { DesignFrameSettings } from './frame-ui/settings';

export type PreviewSource = {
  src: string;
  name: string;
  width: number;
  height: number;
  metadata?: CaptureMetadata;
  edit: DesignFrameSettings;
};

export type Photo = PreviewSource & { id: string; thumbnail: string };

export function release(photo: Photo) {
  if (photo.src.startsWith('blob:')) URL.revokeObjectURL(photo.src);
}

export function outputName(name: string, format: 'jpeg' | 'png') {
  const base = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_').slice(0,120) || 'PhotoFrame';
  return base + '-frame.' + (format === 'jpeg' ? 'jpg' : 'png');
}
