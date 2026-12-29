import type { CaptureMetadata } from './captureMetadata';
import type { DesignFrameSettings } from './frame-ui/settings';

export type Photo = {
  id: string;
  src: string;
  thumbnail: string;
  name: string;
  width: number;
  height: number;
  metadata?: CaptureMetadata;
  edit: DesignFrameSettings;
  sample?: boolean;
};

export function release(photo: Photo) {
  if (photo.src.startsWith('blob:')) URL.revokeObjectURL(photo.src);
}

export function outputName(name: string, format: 'jpeg' | 'png') {
  const base = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_').slice(0,120) || 'PhotoFrame';
  return base + '-frame.' + (format === 'jpeg' ? 'jpg' : 'png');
}
