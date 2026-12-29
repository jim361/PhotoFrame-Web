import { finishBasicFrame, frameGeometry, initialEdit } from '../editor.ts';
import { composeDesignedFrame, planDesignedFrame } from './renderer.ts';
import { frameBackgroundColor, isInstantFrame, usesFramePlan } from './settings.ts';
import type { DesignFrameSettings, DesignMetadata } from './settings.ts';

export async function renderFrameCard(image: HTMLImageElement, size: { width: number; height: number },
  edit: DesignFrameSettings, metadata?: DesignMetadata) {
  const edge = 320;
  const canvas = document.createElement('canvas');
  let keep = false;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('프레임 예시를 그리지 못했습니다.');
    if (usesFramePlan(edit)) {
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      context.drawImage(image, 0, 0);
      const plan = await planDesignedFrame(size.width, size.height, edit, metadata, edge);
      const { drawRect, photoWindow } = plan.geometry;
      const cropped = drawRect.width > photoWindow.width + .5 || drawRect.height > photoWindow.height + .5;
      const padded = (edit.frame === 'instant' || isInstantFrame(edit.frame)) && (drawRect.width < photoWindow.width - .5 || drawRect.height < photoWindow.height - .5);
      const result = await composeDesignedFrame(canvas, edit, metadata, edge, plan, undefined, true);
      return { canvas: result.canvas, note: cropped ? '사진 일부 잘림' : padded ? '사진 창에 빈 여백' : undefined };
    }
    const basic = { ...initialEdit, ...edit };
    const geometry = frameGeometry(size.width, size.height, basic, edge, metadata);
    canvas.width = geometry.width;
    canvas.height = geometry.height;
    context.imageSmoothingQuality = 'high';
    context.fillStyle = frameBackgroundColor(basic);
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, geometry.x, geometry.y, geometry.imageWidth, geometry.imageHeight);
    await finishBasicFrame(context, geometry, size.width, size.height, basic, metadata);
    keep = true;
    return { canvas, note: undefined };
  } finally { if (!keep) canvas.width = canvas.height = 0; }
}
