import { isSocialFrame, setCaptureBlockPosition, setFrameMoveGroup, slotRoles, usesSolverLayout, withoutFrameRegionPositions, withoutOverlayPositions } from './settings.ts';
import type { DesignFrameSettings, FooterLayout, FrameDesign, FrameSlotRole } from './settings';
import type { FooterBlock } from './previewCapture';
import { studioOptions } from './studio.ts';

export type FooterPositions = Partial<Record<FooterBlock | FrameSlotRole | 'captureBlock' | 'palette', { x: number; y: number }>>;

export function withSignatureFooterLayout(design: FrameDesign | undefined, layout: FooterLayout): FrameDesign {
  return { ...design, footerLayout: design?.footerLayout ? layout : { ...layout, base: 'template' } };
}

export function withFooterPositions(edit: DesignFrameSettings, positions: FooterPositions): FrameDesign {
  const design = edit.frameDesign;
  if (edit.frame === 'none') return design ?? {};
  if (positions.palette) {
    if (!design?.palette) return design ?? {};
    return { ...design, palettePositions: { ...design.palettePositions, [edit.frame]: { ...positions.palette } } };
  }
  if (isSocialFrame(edit.frame)) {
    if (edit.frame === 'blurred-print' && studioOptions(edit).blurBlock && positions.captureBlock)
      return setCaptureBlockPosition(design ?? {}, edit.frame, positions.captureBlock);
    const social = design?.socialPositions;
    const updated = { ...social?.[edit.frame] };
    for (const role of slotRoles) {
      const position = positions[role];
      if (role !== 'filmCode' && position) updated[role] = { ...position };
    }
    if (!Object.keys(updated).length) return design ?? {};
    return { ...design, socialPositions: { ...social, [edit.frame]: updated } };
  }
  if (positions.captureBlock) return design?.captureBlock ? setCaptureBlockPosition(design, edit.frame, positions.captureBlock) : design ?? {};
  if (usesSolverLayout(edit)) {
    const updates: NonNullable<FrameDesign['regionPositions']>[typeof edit.frame] = {};
    for (const role of slotRoles) {
      const point = positions[role];
      if (point) updates[role] = { x: point.x, y: point.y };
    }
    if (!Object.keys(updates).length) return design ?? {};
    const regions = design?.regionPositions;
    return { ...design, regionPositions: { ...regions, [edit.frame]: { ...regions?.[edit.frame], ...updates } } };
  }
  if (edit.frame === 'split-signature') {
    const layout = design?.footerLayout;
    return withSignatureFooterLayout(design, { ...layout, positions: { ...layout?.positions, ...positions } });
  }
  const decorationPositions = { ...design?.decorationPositions };
  for (const id of ['caption', 'author', 'camera', 'film'] as const) {
    if (positions[id]) decorationPositions[id] = positions[id];
  }
  if (positions.logo) {
    const previous = decorationPositions.logo;
    const keepReserve = previous ? previous.keepReserve : edit.frame === 'instant' || edit.frame === 'white';
    decorationPositions.logo = keepReserve ? { ...positions.logo, keepReserve: true } : positions.logo;
  }
  return { ...design, decorationPositions };
}

export function resetFooterPlacement(edit: DesignFrameSettings): FrameDesign | undefined {
  const withGroupReset = setFrameMoveGroup(withoutOverlayPositions({ ...edit.frameDesign }, edit.frame), edit.frame, undefined);
  if (isSocialFrame(edit.frame)) {
    const social = edit.frame === 'blurred-print' ? setCaptureBlockPosition(withGroupReset, edit.frame) : withGroupReset;
    return Object.keys(social).length ? social : undefined;
  }
  const design = setCaptureBlockPosition(withoutFrameRegionPositions(withGroupReset, edit.frame), edit.frame);
  if (usesSolverLayout(edit)) {
    if (edit.frame !== 'magazine') delete design.slotPositions;
    if (edit.frame === 'split-signature' && design.footerLayout?.cameraFilmLinked) {
      design.footerLayout = { ...design.footerLayout };
      delete design.footerLayout.cameraFilmLinked;
    }
  } else if (edit.frame === 'split-signature') {
    if (design.footerLayout?.styles) {
      const { positions: _positions, cameraFilmLinked: _link, ...preserved } = design.footerLayout;
      design.footerLayout = preserved;
    } else delete design.footerLayout;
  } else {
    delete design.decorationPositions;
  }
  return Object.keys(design).length ? design : undefined;
}
