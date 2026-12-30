import { extractFrameStyle, frameStylePatch } from './frame-ui/styleLibrary.ts';
import { frameSelectionPatch } from './frame-ui/captureValues.ts';
import type { DesignFrameSettings, FrameKind } from './frame-ui/settings.ts';

// Only geometry and typography belong here. Text and capture values come from the open photo.
function style(frame: FrameKind, design: DesignFrameSettings['frameDesign'], frameWidth = 6) {
  return extractFrameStyle({
    frame, frameWidth, caption: '', frameDesign: { layoutRevision: 1, ...design },
  });
}

const defaults = [
  style('magazine', {
    fields: ['camera', 'film'],
    studio: { magazine: { headingSize: 190, coverInfoLine: true } },
  }),
  style('split-signature', {
    fields: ['camera', 'film'], palette: 'chips', captureBlock: true,
    footerHeights: { 'split-signature': 14 },
    studio: { 'split-signature': { paletteCount: 7, paletteSize: 60, paletteGap: 100 } },
    palettePositions: { 'split-signature': { x: .5, y: .16 } },
    captureBlockPositions: { 'split-signature': { x: .05, y: .56 } },
    captureBlockHeights: { 'split-signature': 70 },
    slotStyles: { camera: { size: 190 }, filmName: { size: 200 }, caption: { size: 125 }, author: { size: 85 } },
    regionPositions: { 'split-signature': {
      caption: { x: .97, y: .5 }, author: { x: .97, y: .8 },
    } },
  }),
  style('vertical-band', { fields: ['camera', 'film'] }),
  style('blurred-print', { fields: ['camera', 'film'] }),
  // The Hakone print uses a photo-proportional border, not the fixed 54:86 crop.
  style('white', {
    basicBackground: 'white', footerHeights: { white: 26.1 },
    slotStyles: {
      camera: { size: 200, weight: 700 }, lens: { size: 200, weight: 700 },
      filmName: { size: 200, weight: 700 }, author: { size: 144, weight: 700 }, caption: { size: 138, weight: 700 },
    },
    explicitLogoSizePercent: { white: 200 }, basicLogoSizePercent: 150,
    regionPositions: { white: {
      camera: { x: .02317, y: .09338 }, lens: { x: .03085, y: .31447 }, filmName: { x: .02451, y: .45377 },
      caption: { x: .5, y: .43768 }, author: { x: .5, y: .60049 }, logo: { x: .5, y: .88796 },
    } },
  }, 2),
];

export function newPhotoEdit(): DesignFrameSettings {
  const blank: DesignFrameSettings = { frame: 'none', frameWidth: 6, caption: '' };
  return { ...blank, ...selectFrame(blank, 'white') };
}

// The picker and its thumbnails must agree. Return to the user's own layout after the first selection.
export function selectFrame(edit: DesignFrameSettings, frame: FrameKind): Partial<DesignFrameSettings> {
  const layout = defaults.find(item => item.frame === frame);
  const design = edit.frameDesign;
  if (frame === edit.frame || frame === 'none' || !layout ||
      design?.frameMemory?.[frame] || design?.studio?.[frame] ||
      (frame !== 'magazine' && design?.footerHeights?.[frame] !== undefined)) {
    return frameSelectionPatch(edit, frame);
  }
  const patch = frameStylePatch(layout, edit);
  if (frame === 'white') {
    patch.frameDesign = { ...patch.frameDesign, basicCapture: true, fields: ['camera', 'lens', 'film'],
      ...(design?.whiteLogo && { whiteLogo: design.whiteLogo }) };
  }
  return patch;
}
