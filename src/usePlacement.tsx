import type { FooterElement } from './frame-ui/previewCapture.ts';
import type { SlotStyle } from './frame-ui/settings.ts';
import { frameLogoSize, inheritedFrameTextColor, isEditableDecorationText, isFrameTextHexColor, isSocialFrame, isSolverFrame, setFrameMoveGroup, solverTemplate, withFrameLogoSize } from './frame-ui/settings';
import { resetFooterPlacement, withFooterPositions, withSignatureFooterLayout } from './frame-ui/footerPlacement';
import type { FooterPositions } from './frame-ui/footerPlacement';
import { FrameArrangeControls } from './frame-ui/FrameArrangeControls';
import { FooterStyleControls } from './frame-ui/FooterStyleControls';
import { PaletteControls } from './frame-ui/PaletteControls';
import { studioOptions, studioPatch } from './frame-ui/studio.ts';
import { FooterOverlay } from './frame-ui/FooterOverlay';
import { footerSelectionGroup, slotRole, type FooterRect } from './frame-ui/footerSnap';
import { useState } from 'react';
import type { PreviewSource } from './photos';
import type { FramePreviewCapture } from './frame-ui/previewCapture';

export function usePlacement(photo: PreviewSource, updateFrame: (patch: Partial<PreviewSource['edit']>) => void,
  displayCapture: FramePreviewCapture | undefined, fresh: boolean, editing: boolean) {
  const [selected, setSelected] = useState<FooterElement>();
  const [footerGuides, showFooterGuides] = useState(true);
  const frameCapture = fresh ? displayCapture : undefined;
  const signatureFooter = photo?.edit.frame === 'split-signature';
  const solverLayout = photo && solverTemplate(photo.edit);

  const social = photo && isSocialFrame(photo.edit.frame);
  const overlayMoved = photo && photo.edit.frame !== 'none' && (!!photo.edit.frameDesign?.palettePositions?.[photo.edit.frame]
    || (photo.edit.frame === 'blurred-print' && !!photo.edit.frameDesign?.captureBlockPositions?.['blurred-print'])
    || (isSocialFrame(photo.edit.frame) && !!photo.edit.frameDesign?.socialPositions?.[photo.edit.frame]));

  const footerLayout = signatureFooter ? photo.edit.frameDesign?.footerLayout : undefined;
  const decorationPositions = signatureFooter ? undefined : photo?.edit.frameDesign?.decorationPositions;
  const supportsLink = solverLayout ? solverLayout.moveGroups?.some(group => group.includes('camera') && group.includes('filmName')) : signatureFooter;
  const storedGroup = photo && photo.edit.frame !== 'none' ? photo.edit.frameDesign?.moveGroups?.[photo.edit.frame] : undefined;
  const legacyLinked = !!supportsLink && footerLayout?.cameraFilmLinked === true;
  const hasCustomPlacement = !!overlayMoved || storedGroup !== undefined || (!!photo && !social && (
    (photo.edit.frame !== 'none' && !!photo.edit.frameDesign?.captureBlockPositions?.[photo.edit.frame])
    || (solverLayout
      ? (photo.edit.frame !== 'magazine' && !!photo.edit.frameDesign?.slotPositions)
        || (isSolverFrame(photo.edit.frame) && !!photo.edit.frameDesign?.regionPositions?.[photo.edit.frame])
      : !!(footerLayout?.positions || legacyLinked || decorationPositions))));
  const moveGroup: FooterElement[] = storedGroup ?? (legacyLinked ? ['camera', 'film'] : []);
  const placementPreview = displayCapture?.footerLayout;
  const footerSelection = editing && placementPreview?.elements.some(e => e.id === selected) ? selected : undefined;
  const selectedElement = placementPreview?.elements.find(element => element.id === footerSelection);
  const selectedTextStyle = !footerSelection || footerSelection === 'logo' || footerSelection === 'palette' ? undefined
    : photo?.edit.frame === 'blurred-print' && footerSelection !== 'filmCode'
      ? { size: studioOptions(photo.edit).blurTextSizes?.[footerSelection] }
    : social ? undefined
    : solverLayout ? photo?.edit.frameDesign?.slotStyles?.[slotRole(footerSelection)]
    : signatureFooter && footerSelection !== 'filmCode' ? footerLayout?.styles?.[footerSelection]
    : isEditableDecorationText(footerSelection, photo?.edit.frameDesign?.captureBlock) ? photo?.edit.frameDesign?.decorationStyles?.[footerSelection] : undefined;
  const selectedPlacement = footerSelection && placementPreview
    ? footerSelectionGroup(placementPreview, footerSelection, moveGroup) : undefined;
  const selectedUnit = footerSelection && footerSelection !== 'palette' && placementPreview
    ? footerSelectionGroup(placementPreview, footerSelection, [])?.members.map(item => item.id) : undefined;
  function setLogoSize(size: number) {
    if (!photo) return;
    updateFrame({ frameDesign: withFrameLogoSize(photo.edit, size) });
  }
  function focusFooterElement(selected: FooterElement) {
    setSelected(selected);
    document.querySelector<HTMLButtonElement>(`.frame-footer-hit[data-frame-element="${selected}"]`)?.focus({ preventScroll: true });
  }
  function moveFooterBlocks(positions: FooterPositions) {
    if (!editing) return;
    updateFrame({ frameDesign: withFooterPositions(photo.edit, positions) });
  }

  function restoreFooterPlacement() {
    if (!editing || !fresh) return;
    updateFrame({ frameDesign: resetFooterPlacement(photo.edit) });
  }

  function changeMoveGroup(members: FooterElement[]) {
    if (!editing || !fresh) return;
    const next = members.length || legacyLinked ? members : undefined;
    const design = setFrameMoveGroup({ ...photo.edit.frameDesign }, photo.edit.frame, next);
    updateFrame({ frameDesign: Object.keys(design).length ? design : undefined });
  }

  function toggleGroupMember() {
    if (!selectedUnit?.length) return;
    const retained = moveGroup.filter(id => !selectedUnit.includes(id));
    changeMoveGroup(retained.length < moveGroup.length ? retained : [...retained, ...selectedUnit]);
  }

  function styleFooterText(id: Exclude<FooterElement, 'logo' | 'palette'>, patch: SlotStyle) {
    if (!editing || !fresh
      || (patch.color !== undefined && !isFrameTextHexColor(patch.color))) return;
    function applyToRole<K extends string>(current: Partial<Record<K, SlotStyle>> | undefined, key: K) {
      const styles: Partial<Record<K, SlotStyle>> = { ...current };
      const override = { ...styles[key], ...patch };
      if (override.font === undefined) delete override.font;
      if (override.size === undefined) delete override.size;
      if (override.weight === undefined) delete override.weight;
      if (override.color === undefined) delete override.color;
      if (Object.keys(override).length) styles[key] = override;
      else delete styles[key];
      return Object.keys(styles).length ? styles : undefined;
    }
    if (photo.edit.frame === 'blurred-print' && id !== 'filmCode') {
      const sizes = { ...studioOptions(photo.edit).blurTextSizes };
      if (patch.size === undefined) delete sizes[id];
      else sizes[id] = patch.size;
      updateFrame(studioPatch(photo.edit, { blurTextSizes: Object.keys(sizes).length ? sizes : undefined }));
      return;
    }
    if (solverLayout) {
      const role = slotRole(id), design = { ...photo.edit.frameDesign };
      const styles = applyToRole(design.slotStyles, role);
      if (styles) design.slotStyles = styles;
      else delete design.slotStyles;
      if (photo.edit.frame === 'magazine' && id === 'caption' && Object.hasOwn(patch, 'size')
        && studioOptions(photo.edit).headingSize !== undefined) {
        updateFrame(studioPatch({ frame: photo.edit.frame, frameDesign: design }, { headingSize: undefined }));
      } else updateFrame({ frameDesign: design });
      return;
    }
    if (signatureFooter && id !== 'filmCode') {
      const next = { ...footerLayout };
      const styles = applyToRole(next.styles, id);
      if (styles) next.styles = styles;
      else delete next.styles;
      if (footerLayout || styles) updateFrame({ frameDesign: withSignatureFooterLayout(photo.edit.frameDesign, next) });
      return;
    }
    if (isEditableDecorationText(id, photo.edit.frameDesign?.captureBlock)) {
      const design = { ...photo.edit.frameDesign };
      const styles = applyToRole(design.decorationStyles, id);
      if (styles) design.decorationStyles = styles;
      else delete design.decorationStyles;
      updateFrame({ frameDesign: Object.keys(design).length ? design : undefined });
    }
  }
  // Only the focused handle can continue a move while a fresh capture is pending.
  const overlay = (crop?: FooterRect) => editing && <FooterOverlay key={photo.edit.frame} crop={crop} preview={frameCapture?.footerLayout} selected={footerSelection}
    moveGroup={moveGroup} select={setSelected} showGuides={footerGuides} move={moveFooterBlocks} />;
  const inspector = editing && <FooterStyleControls custom={hasCustomPlacement}
          showGuides={footerGuides} setShowGuides={showFooterGuides}
          shortcuts={placementPreview?.elements.map(({ id }) => id) ?? []}
          measuring={!!placementPreview && !frameCapture}
          select={focusFooterElement} position={selectedPlacement?.position} canMove={selectedPlacement?.canMove}
          setPosition={(axis, value) => {
            if (!frameCapture) return;
            const placement = selectedPlacement?.place(axis, value / 100);
            if (placement?.moved) moveFooterBlocks(placement.positions);
          }}
          autoPlaced={selectedPlacement?.isCaptureBlock}
          moveGroup={moveGroup} grouped={!!selectedUnit?.some(id => moveGroup.includes(id))}
          toggleGroupMember={selectedUnit?.length ? toggleGroupMember : undefined}
          clearGroup={() => changeMoveGroup([])}
          arrangeTools={<FrameArrangeControls preview={frameCapture?.footerLayout} selected={footerSelection} moveGroup={moveGroup}
            withinSlot={social && footerSelection !== 'palette'} move={moveFooterBlocks} />}
          canResizeText={photo.edit.frame === 'blurred-print'}
          canStyleText={!social && footerSelection !== 'palette' && (!!solverLayout || signatureFooter || isEditableDecorationText(footerSelection, photo?.edit.frameDesign?.captureBlock))}
          selected={footerSelection} text={selectedElement?.text} sizeFitted={selectedElement?.sizeFitted}
          renderedStyle={selectedElement?.textStyle} fittedSize={selectedElement?.fittedSize}
          override={footerSelection === 'caption' && photo.edit.frame === 'magazine' && studioOptions(photo.edit).headingSize !== undefined
            ? { ...selectedTextStyle, size: studioOptions(photo.edit).headingSize } : selectedTextStyle}
          defaultFont={photo.edit.captionFont} defaultSize={photo.edit.captionSize} defaultColor={inheritedFrameTextColor(photo.edit)}
          logoSize={frameLogoSize(photo.edit)} setLogoSize={setLogoSize}
          onApplyLogoSize={solverLayout && isSolverFrame(photo.edit.frame) && photo.edit.frameDesign?.explicitLogoSizePercent?.[photo.edit.frame] === undefined
            ? () => setLogoSize(frameLogoSize(photo.edit)) : undefined}
          paletteEditor={footerSelection === 'palette' && <PaletteControls edit={photo.edit} update={updateFrame} />}
          restore={restoreFooterPlacement} applyStyle={styleFooterText} />;
  return { overlay, inspector, footerSelection, clearSelection: () => setSelected(undefined) };
}
