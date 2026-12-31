import { frameContrastWarning } from './frame-ui/frameContrast';
import { prepareZipPart } from './zipPart';
import { frameGeometry, loadImage, renderFrame } from './editor';
import { frameOutputAppearance } from './frame-ui/frameOutputAppearance';
import { checkFrameOutputExport, frameOutputPixels, frameRatios, validateFrameOutput } from './frame-ui/output';
import type { FrameOutput } from './frame-ui/output';
import { planDesignedFrame } from './frame-ui/renderer';
import { usesFramePlan } from './frame-ui/settings';
import { frameLogoId, missingLogo } from './frame-ui/brandCatalog';
import { checkPhotoSize } from './imagePreflight';
import type { Photo } from './photos';

export type FileOptions = { format: 'jpeg' | 'png'; quality: number; maxEdge?: number };
export type ExportSettings = FileOptions & { outerRatio: string };
export type Size = { width: number; height: number };
export type RenderedFile = Size & { blob: Blob; warning: string; lines: string };

export function exportError(error: unknown) {
  return error instanceof Error && error.message ? error.message : '사진을 만들지 못했습니다. 출력 설정을 확인해 주세요.';
}

// The outer ratio belongs to this download only. Replace an existing matte,
// retaining the fixed print sheet or the cover's text layout inside it.
export function outputPhotos(photos: Photo[], outerRatio: string) {
  const ratio = frameRatios.find(item => item.label === outerRatio);
  if (!ratio) return photos;
  const appearance = frameOutputAppearance.read();
  return photos.map(photo => {
    const saved = photo.edit.frameOutput;
    if (saved && !validateFrameOutput(saved)) return photo; // Report the invalid edit in preflight.
    const { color, borderColor } = saved ?? appearance;
    const inner = saved?.mode === 'matte' ? saved.inner
      : photo.edit.frame === 'magazine' ? saved
      : saved?.mode === 'print' ? { mode: saved.mode, widthMm: saved.widthMm, heightMm: saved.heightMm, dpi: saved.dpi }
      : color === undefined && borderColor === undefined ? saved : undefined;
    const frameOutput: FrameOutput = { mode: 'matte', width: ratio.width, height: ratio.height,
      ...(inner && { inner }), ...(saved?.coverAnchor && { coverAnchor: saved.coverAnchor }),
      ...(color !== undefined && { color }), ...(borderColor !== undefined && { borderColor }) };
    return { ...photo, edit: { ...photo.edit, frameOutput } };
  });
}

export async function measureOutput(photo: Photo, maxEdge: number | undefined, signal: AbortSignal) {
  const { width, height, edit, metadata } = photo;
  const missing = missingLogo(frameLogoId(edit));
  if (missing) throw new Error(missing + ' 로고 파일이 없습니다. 원래 PNG를 등록하거나 로고 선택을 해제하세요.');
  checkPhotoSize(width, height);
  const output = edit.frameOutput;
  checkFrameOutputExport(output, maxEdge);
  const sheet = output?.mode === 'matte' ? output.inner : undefined;
  if (sheet?.mode === 'print') checkFrameOutputExport(sheet, maxEdge);
  const edge = maxEdge ?? Infinity;
  const plan = usesFramePlan(edit) ? await planDesignedFrame(width, height, edit, metadata, edge, signal) : undefined;
  const size = plan?.geometry ?? frameGeometry(width, height, edit, edge, metadata);
  if (sheet?.mode === 'print') {
    const pixels = frameOutputPixels(sheet);
    if (size.width < pixels.width || size.height < pixels.height)
      throw new Error('바깥 여백을 더하면 지정한 출력 크기가 줄어듭니다. 긴 변을 늘리거나 현재 프레임 비율을 선택하세요.');
  }
  return { width: size.width, height: size.height, warning: [...(plan?.solver?.warnings ?? []), frameContrastWarning(edit, metadata)].filter(Boolean).join(' ') };
}

// One outstanding decode / canvas at a time, including after a dialog change.
// renderFrame and toBlob cannot be interrupted, so discard late results.
let pending = Promise.resolve();

export function renderFile(photo: Photo, options: FileOptions, signal: AbortSignal) {
  const task = pending.then(async (): Promise<RenderedFile> => {
    signal.throwIfAborted();
    const image = await loadImage(photo.src);
    try {
      signal.throwIfAborted();
      const { canvas, warnings, capture } = await renderFrame(image, photo.edit, photo.metadata, options.maxEdge);
      try {
        signal.throwIfAborted();
        if (capture.error) throw new Error(capture.error);
        if (capture.footerOverflow) throw new Error('문구가 영역을 벗어납니다. 크기와 위치를 확인하세요.');
        const type = 'image/' + options.format;
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
          value => value?.type === type && value.size ? resolve(value) : reject(new Error('이미지 크기를 줄인 후 다시 시도해 주세요.')),
          type, options.quality / 100));
        signal.throwIfAborted();
        return { blob, width: canvas.width, height: canvas.height, warning: [...warnings, frameContrastWarning(photo.edit, photo.metadata, capture)].filter(Boolean).join(' '),
          lines: capture.lines.map(line => line.text).join(' · ') };
      } finally { canvas.width = canvas.height = 0; }
    } finally { image.removeAttribute('src'); }
  });
  pending = task.then(() => {}, () => {});
  return task;
}

export function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Chrome consumes a download URL asynchronously, after the dialog is gone.
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

export function makeZip(photos: Photo[], options: FileOptions, signal: AbortSignal,
  progress: (completed: number, bytes: number) => void, start = 0) {
  return prepareZipPart(photos, options.format, start, photo => renderFile(photo, options, signal), signal, progress);
}
