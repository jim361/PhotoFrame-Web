import type { Photo } from './photos';
import { designOptions } from './frame-ui/settings.ts';
import { frameSelectionPatch } from './frame-ui/captureValues.ts';
import type { FrameStyle } from './frame-ui/styleLibrary';
import { validFrameOutput } from './frame-ui/output.ts';
import { studioPatch } from './frame-ui/studio.ts';
import { coverText, extractFrameStyle, extractRollStyle, frameStylePatch } from './frame-ui/styleLibrary.ts';

function styleForTarget(style: FrameStyle, edit: Photo['edit']): FrameStyle {
  if (style.roll) return style;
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
  return targetStyle;
}

function prepareFrameBatch(source: Photo, includeRoll: boolean, includePlace: boolean, includeOutput: boolean) {
  const extract = includeRoll ? extractRollStyle : extractFrameStyle;
  const style = extract(source.edit, includePlace);
  const text = includePlace && style.frame === 'magazine' ? coverText(source.edit) : undefined;
  const output = source.edit.frameOutput;
  if (includeOutput && output !== undefined && !validFrameOutput(output, false)) {
    throw new Error('적용할 수 없는 출력 규격입니다.');
  }
  return (edit: Photo['edit']) => {
    const patch = frameStylePatch(styleForTarget(style, edit), edit, includeOutput);
    if (includeOutput && !includeRoll) patch.frameOutput = output && { ...output };
    if (text?.caption) patch.caption = text.caption;
    if (text?.subtitle) {
      Object.assign(patch, studioPatch({ ...edit, ...patch }, { subtitle: text.subtitle }));
    }
    const next = { ...edit, ...patch };
    // Text and output dimensions are not necessarily part of the extracted style.
    if (next.caption !== edit.caption
      || next.frameDesign?.studio?.magazine?.subtitle !== edit.frameDesign?.studio?.magazine?.subtitle
      || (includeOutput && !includeRoll && JSON.stringify(next.frameOutput) !== JSON.stringify(edit.frameOutput))
      || (style.frame === 'instant' && next.frameDesign?.instantFooterHeight !== edit.frameDesign?.instantFooterHeight)
      || JSON.stringify(extract(next)) !== JSON.stringify(extract(edit))) return patch;
  };
}

export function previewFrameBatch(source: Photo, targets: Photo[], includeRoll = false, includePlace = false, includeOutput = includeRoll): Photo[] {
  const patchFor = prepareFrameBatch(source, includeRoll, includePlace, includeOutput);
  return targets.map(photo => {
    const patch = patchFor(photo.edit);
    if (!patch) return photo;
    const preview = { ...photo };
    preview.edit = { ...photo.edit, ...patch };
    return preview;
  });
}
