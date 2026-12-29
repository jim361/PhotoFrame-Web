import { extractFrameStyle, frameStylePatch } from './frame-ui/styleLibrary.ts';
import type { DesignFrameSettings } from './frame-ui/settings.ts';

// The finished prints stay in the viewer. A saved layout contains no photo or example caption.
function print(file: string, title: string, subject: string, frame: DesignFrameSettings['frame'],
  design: DesignFrameSettings['frameDesign']) {
  const style = extractFrameStyle({
    frame, frameWidth: 6, caption: '', frameDesign: { layoutRevision: 1, ...design },
  });
  return { file, title, subject, style };
}

export const prints = [
  print('skytree-cover', '잡지 표지', '도쿄 스카이트리', 'magazine', { fields: ['camera', 'film'] }),
  print('crossing-bar', '정보 바', '은행나무 거리', 'split-signature', {
    fields: ['camera', 'lens', 'film'], palette: 'chips', captureBlock: true,
    studio: { 'split-signature': { paletteCount: 7 } },
  }),
  print('tower-band', '세로 띠지', '도쿄 타워', 'vertical-band', { fields: ['camera', 'film'] }),
  print('sunset-blur', '흐린 배경', '도심의 일몰', 'blurred-print', { fields: ['camera', 'film'] }),
  print('shops-ivory', '아이보리 테두리', '밤의 상점가', 'white', {
    basicBackground: 'ivory', footerHeights: { white: 13 },
  }),
];

export function printPatch(index: number, edit: DesignFrameSettings) {
  return frameStylePatch(prints[index].style, edit);
}
