import { capturePanelEdit } from './captureValues.ts';
import { frameContent } from './content.ts';
import { frameBackgroundColor } from './settings.ts';
import type { DesignFrameSettings, DesignMetadata } from './settings.ts';
import type { FramePreviewCapture } from './previewCapture.ts';

export function luminance(hex: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16) / 255;
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
}

export function frameContrastWarning(edit: DesignFrameSettings, metadata?: DesignMetadata, capture?: FramePreviewCapture) {
  if (edit.frame === 'none') return '';
  const blur = capture?.footerLayout?.blurContrast;
  if (blur && blur.currentRatio < 4.5) return '흐린 배경에서 글자 대비가 낮습니다. 공통 글자 서식에서 색을 비교하세요.';
  const sampled = capture?.footerLayout?.elements.filter(item => {
    const contrast = item.textStyle?.coverContrast;
    return item.text && contrast && contrast.currentRatio < 4.5;
  });
  if (sampled?.length) return '배경과 글자색이 비슷합니다. 배치에서 색을 확인하세요. ' + sampled.map(item => item.text).join(' · ');
  const ink = edit.frameDesign?.textColor;
  if (!ink || ink === 'auto' || edit.frame === 'magazine' || edit.frame === 'blurred-print') return '';
  const { caption, author, camera, lens, film, settings, dateTime } = frameContent(capturePanelEdit(edit), metadata);
  const levels = [luminance(ink), luminance(frameBackgroundColor(edit))];
  return [caption, author, camera, lens, film, settings, dateTime].some(line => line.trim()) &&
    (Math.max(...levels) + .05) / (Math.min(...levels) + .05) < 4.5
    ? '글자와 프레임 색이 비슷해 읽기 어려울 수 있습니다.' : '';
}
