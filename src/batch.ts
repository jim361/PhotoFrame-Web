import type { Photo } from './photos';
import { designOptions } from './frame-ui/settings';
import { frameSelectionPatch } from './frame-ui/captureValues';
import type { FrameStyle } from './frame-ui/styleLibrary';
import { extractRollStyle, extractFrameStyle, frameStylePatch } from './frame-ui/styleLibrary';

function frameBatchStylePatch(style: FrameStyle, edit: Photo['edit']) {
  const placeChanged = style.place !== undefined && style.place !== edit.caption;
  if (style.roll) {
    const patch = frameStylePatch(style, edit);
    const next = { ...edit, ...patch };
    return !placeChanged && JSON.stringify(extractRollStyle(next)) === JSON.stringify(extractRollStyle(edit)) ? undefined : patch;
  }
  const frameEdit = edit.frameDesign?.frameMemory || edit.frameDesign?.studio || style.studio
    ? { ...edit, ...frameSelectionPatch(edit, style.frame) }
    : { ...edit, frame: style.frame };
  const targetOptions = designOptions(frameEdit);
  const fields = [...targetOptions.fields];
  if (style.frame !== 'magazine' && !frameEdit.frameDesign?.fields && edit.filmName?.trim() && !fields.includes('film')) fields.push('film');
  const targetStyle = { ...style, captureFields: [...(frameEdit.captureFields ?? [])] };
  if (style.frameDesign) targetStyle.frameDesign = { ...style.frameDesign, fields, logo: targetOptions.logo, focalLength: targetOptions.focalLength };
  const logoKey = style.frame === 'white' ? 'whiteLogo' : style.frame === 'instant' ? 'instantLogo' : undefined;
  if (logoKey) {
    const layout = { ...style.frameLayout };
    const logo = frameEdit.frameDesign?.[logoKey];
    if (logo === undefined) delete layout[logoKey];
    else layout[logoKey] = logo;
    if (Object.keys(layout).length) targetStyle.frameLayout = layout;
    else delete targetStyle.frameLayout;
  }
  const patch = frameStylePatch(targetStyle, edit);
  const next = { ...edit, ...patch };
  // Compare extracted styles so layout key order does not create a second undo entry.
  if (placeChanged || (style.frame === 'instant' && next.frameDesign?.instantFooterHeight !== edit.frameDesign?.instantFooterHeight)
    || JSON.stringify(extractFrameStyle(next)) !== JSON.stringify(extractFrameStyle(edit))) return patch;
}

export function previewFrameBatch(source: Photo, targets: Photo[], includeRoll = false, includePlace = false): Photo[] {
  const style = includeRoll ? extractRollStyle(source.edit, includePlace) : extractFrameStyle(source.edit, includePlace);
  return targets.map(photo => {
    const patch = frameBatchStylePatch(style, photo.edit);
    if (!patch) return photo;
    const preview = { ...photo };
    preview.edit = { ...photo.edit, ...patch };
    return preview;
  });
}
