import { designedGeometry, galleryBorder } from './geometry.ts';
import { designOptions, isInstantFrame } from './settings.ts';
import type { DesignFrameSettings } from './settings';

/** The caller supplies dimensions after photo rotation/crop, not the source dimensions. */
export function effectiveFrameLayout(edit: DesignFrameSettings, photoSize?: { width: number; height: number }) {
  if (!photoSize) return undefined;
  const geometry = designedGeometry(photoSize.width, photoSize.height, edit, 1280);
  const { photoWindow, drawRect } = geometry;
  const options = designOptions(edit);
  const tolerance = Math.max(photoWindow.width, photoWindow.height) * 1e-7;
  const border = edit.frame === 'gallery' ? galleryBorder(photoSize.width, photoSize.height, edit) : undefined;
  const outerWidth = photoSize.width + (border?.left ?? 0) + (border?.right ?? 0);
  const borderMinimumFooter = (border?.bottom ?? 0) / outerWidth * 100;
  return {
    positionX: isInstantFrame(edit.frame) && options.fit === 'cover' && drawRect.width - photoWindow.width > tolerance,
    positionY: isInstantFrame(edit.frame) && options.fit === 'cover' && drawRect.height - photoWindow.height > tolerance,
    borderMinimumFooter,
    minimumFooterHeight: Math.max(options.footerHeight, borderMinimumFooter),
    photoWidthPercent: photoSize.width / outerWidth * 100,
  };
}
