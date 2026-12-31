import { AlignCenter, AlignLeft, AlignRight, Link2, Unlink2 } from 'lucide-react';
import { isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentProps, KeyboardEvent, ReactNode } from 'react';
import { frameNames, initialEdit, loadImage } from './editor';
import { InstalledCaptionFonts } from './frame-ui/InstalledCaptionFonts';
import type { DesignFrameSettings, DesignMetadata, FrameKind } from './frame-ui/settings';
import { activeFrameFooterHeight, designOptions, footerHeightPatch, frameMargins, frameLayoutFields, informationLabels, isDesignedFrame, isInstantFrame, isSolverFrame, setExplicitLogoSize, setFrameMoveGroup, usesSolverLayout, withoutFrameRegionPositions } from './frame-ui/settings';
import { availableInformation, frameContent } from './frame-ui/content';
import { frameMetadataState } from './frame-ui/metadataOverrides';
import { DesignControls } from './frame-ui/DesignControls';
import type { FrameView } from './frame-ui/DesignControls';
import type { FooterStyleControls } from './frame-ui/FooterStyleControls';
import { StudioControls } from './frame-ui/StudioControls';
import { frameTitle, isBorder, isInfoBar } from './frame-ui/frameMenu';
import type { BorderStyle, InfoBar, MenuFrame } from './frame-ui/frameMenu';
import { resetStudio, studioOptions, studioPatch } from './frame-ui/studio';
import { OutputControls } from './frame-ui/OutputControls';
import type { FrameOutput, StoredFrameOutput } from './frame-ui/output';
import { StyleLibraryControls } from './frame-ui/StyleLibraryControls';
import { CapturePresetControls } from './frame-ui/CapturePresetControls';
import { FramePercentInput } from './frame-ui/FramePercentInput';
import { capturePanelEdit } from './frame-ui/captureValues';
import { selectFrame } from './frameDefaults';
import type { CaptureBatchRequest } from './frame-ui/captureValues';
import { useFrameTextInput } from './frame-ui/useFrameTextInput';
import { renderFrameCard } from './frame-ui/thumbnailRender';
import { withFooterPositions } from './frame-ui/footerPlacement';
import type { FramePreviewCapture } from './frame-ui/previewCapture';
import { captionFontFamily, captionFonts, frameStyleSizeMin, frameStyleSizeMax } from './frameText';
import { isSocialFrame, withoutOverlayPositions } from './frame-ui/settings';
import type { CaptionPreset } from './frameText';
import './frame-presets.css';
import './frame-ui/frame-picker.css';

const alignments = [
  { key: 'left', label: '왼쪽', Icon: AlignLeft }, { key: 'center', label: '가운데', Icon: AlignCenter },
  { key: 'right', label: '오른쪽', Icon: AlignRight },
] as const;
const borderHint = '사진 둘레에 여백 추가';
const styleCards: Record<MenuFrame, string> = {
  none: '프레임 없이 사진만 표시', white: borderHint, instant: borderHint,
  gallery: borderHint, 'exif-bar': '사진 하단에 촬영 정보와 로고', 'split-signature': '사진 하단에 촬영 정보와 로고',
  magazine: '사진 위에 큰 제목과 서명', 'vertical-band': '좌우 띠지에 지명과 촬영 정보를 세로로 배치',
  'blurred-print': '흐린 배경 위에 사진 전체와 촬영 정보 표시',
};

function frameIcon(frame: MenuFrame) {
  const edge = <rect x="5" y="2.5" width="22" height="27" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" />;
  function picture(x: number, y: number, width: number, height: number) {
    return <g transform={`translate(${x} ${y})`}>
      <rect width={width} height={height} opacity=".22" />
      <circle cx={width * .69} cy={height * .27} r="1.6" />
      <path opacity=".78" d={`M0 ${height * .7} L${width * .32} ${height * .43} L${width * .62} ${height * .72}
        L${width * .82} ${height * .56} L${width} ${height * .72} V${height} H0Z`} />
    </g>;
  }
  const shapes = {
    none: <g fill="none" stroke="currentColor" strokeWidth="1.25"><circle cx="16" cy="16" r="11" /><path d="M8 24L24 8" /></g>,
    border: <>{edge}{picture(8, 6, 16, 20)}</>,
    info: <>{edge}{picture(5.5, 3, 21, 18)}<path d="M8 24.5h10V26H8zM21 24h3v3h-3z" /></>,
    'blurred-print': <>{[0, 1, 2].map(i => <rect key={i} opacity=".14" x={4 + i} y={2 + i} width={24 - i*2} height={28 - i*2} rx="2" />)}
      <rect x="8" y="6" width="16" height="20" fill="var(--well)" />{picture(8, 6, 16, 20)}</>,
    'vertical-band': <>{edge}{picture(12, 3, 14.5, 26)}<path d="M8 6h1.5v10H8zM8 22h1.5v4H8z" /></>,
    magazine: <>{edge}{picture(5.5, 3, 21, 26)}<path d="M8 6h16v2.5H8zM8 10h7v1H8z" /></>,
  };
  return <svg viewBox="0 0 32 32" width="32" height="32" fill="currentColor" aria-hidden="true">
    {shapes[isBorder(frame) ? 'border' : isInfoBar(frame) ? 'info' : frame]}
  </svg>;
}

const frameViews = [['shape', '프레임'], ['capture', '촬영 정보'], ['content', '글·로고'], ['placement', '배치'], ['output', '출력 설정']] as const;
const frameViewKeys = frameViews.map(([key]) => key);

export function revealFrameControl(target: HTMLElement | null | undefined, selectView: (view: FrameView) => void) {
  if (!target) return;
  const section = target.closest<HTMLElement>('[data-frame-view]');
  const view = section?.dataset.frameView;
  if (view === 'shape' || view === 'content' || view === 'capture' || view === 'placement') selectView(view);
  for (let group = target.closest('details'); group && section?.contains(group); group = group.parentElement?.closest('details') ?? null) {
    group.open = true;
  }
  requestAnimationFrame(() => {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  });
}

type FrameControlsProps = {
  navigation?: { view: FrameView; setView: (view: FrameView) => void };
  edit: DesignFrameSettings; update: (patch: Partial<DesignFrameSettings>) => boolean | void; metadata?: DesignMetadata;
  photoSize?: { width: number; height: number };
  preview?: FramePreviewCapture;
  openExport?: () => void;
  footerEditor?: ReactNode;
  openFrameBatch?: () => void;
  openCaptureBatch?: (request: CaptureBatchRequest) => void;
};

function useFrameStyleThumbnails(view: FrameView, { edit, metadata, photoSize, preview }:
  Pick<FrameControlsProps, 'edit' | 'metadata' | 'photoSize' | 'preview'>) {
  const picker = useRef<HTMLElement>(null);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [notes, setNotes] = useState<Partial<Record<FrameKind, string>>>({});
  const { width, height } = photoSize ?? {};
  const imageSource = preview?.image;

  useEffect(() => {
    if (view !== 'shape' || !cardsOpen || !picker.current) return;
    const canvases = [...picker.current.querySelectorAll<HTMLCanvasElement>('canvas[data-frame]')];
    if (!imageSource || !width || !height) {
      for (const canvas of canvases) canvas.width = canvas.height = 0;
      setNotes({});
      return;
    }
    let active = true;
    async function paintCards(imageUrl: string, size: { width: number; height: number }) {
      const image = await loadImage(imageUrl);
      const labels: Partial<Record<FrameKind, string>> = {};
      for (const target of canvases) {
        if (!active) return;
        const frame = target.dataset.frame as FrameKind;
        try {
          const cardEdit = { ...edit, ...selectFrame(edit, frame) };
          const sampleTitle = (frame === 'magazine' || frame === 'vertical-band') && !cardEdit.caption.trim();
          const result = await renderFrameCard(image, size, sampleTitle ? { ...cardEdit, caption: 'STUDIO' } : cardEdit, metadata);
          try {
            if (!active) return;
            target.width = result.canvas.width;
            target.height = result.canvas.height;
            target.getContext('2d')?.drawImage(result.canvas, 0, 0);
            labels[frame] = sampleTitle ? frame === 'vertical-band' ? '지명 예시' : '표지 제목 예시' : result.note;
          } finally { result.canvas.width = result.canvas.height = 0; }
        } catch {
          if (!active) return;
          target.width = target.height = 0;
          labels[frame] = '예시를 그리지 못했습니다';
        }
      }
      if (active) setNotes(labels);
    }
    const timer = window.setTimeout(() => {
      void paintCards(imageSource, { width, height }).catch(() => {
        if (!active) return;
        for (const canvas of canvases) canvas.width = canvas.height = 0;
        setNotes({});
      });
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [view, cardsOpen, imageSource, width, height, edit, metadata]);
  return { picker, cardsOpen, setCardsOpen, notes };
}

function resetFrameLayout(edit: DesignFrameSettings): Partial<DesignFrameSettings> {
  const designed = isDesignedFrame(edit.frame);
  const solver = usesSolverLayout(edit);
  const patch: Partial<DesignFrameSettings> = { captionAlign: undefined, captionSize: undefined };
  if (edit.frameDesign) edit = { ...edit, frameDesign: withoutOverlayPositions(edit.frameDesign, edit.frame) };
  if (isSocialFrame(edit.frame)) {
    const { logoSize, logoSizePercent, ...preserved } = setFrameMoveGroup({ ...edit.frameDesign }, edit.frame, undefined);
    return { ...patch, frameDesign: Object.keys(preserved).length ? preserved : undefined };
  }
  if (edit.frame === 'magazine') {
    const ungrouped = setFrameMoveGroup({ ...edit.frameDesign }, edit.frame, undefined);
    const { slotStyles, logoSize, logoSizePercent, ...preserved } = withoutFrameRegionPositions(ungrouped, edit.frame);
    const reset = setExplicitLogoSize(preserved, edit.frame);
    return { ...patch, frameDesign: Object.keys(reset).length ? reset : undefined };
  }
  if (edit.frameMargins !== undefined) patch.frameMargins = undefined;
  if (!designed || edit.frame === 'gallery') patch.frameWidth = initialEdit.frameWidth;
  if (edit.frameDesign || isInstantFrame(edit.frame)) {
    const ungrouped = setFrameMoveGroup(footerHeightPatch(edit, undefined).frameDesign ?? {}, edit.frame, undefined);
    const { layout, swapSides, separator, logoSize, footerHeight, fit, positionX, positionY, ...preserved } = withoutFrameRegionPositions(ungrouped, edit.frame);
    for (const key of frameLayoutFields) delete preserved[key];
    if (solver) {
      delete preserved.slotPositions;
      delete preserved.slotStyles;
      if (edit.frame === 'split-signature' && preserved.footerLayout?.cameraFilmLinked) {
        preserved.footerLayout = { ...preserved.footerLayout };
        delete preserved.footerLayout.cameraFilmLinked;
      }
      if (!designed) delete preserved.basicLogoSizePercent;
    } else if (edit.frame === 'split-signature') delete preserved.footerLayout;
    else {
      delete preserved.decorationPositions;
      delete preserved.decorationStyles;
      if (edit.frame === 'white' || edit.frame === 'instant') delete preserved.basicLogoSizePercent;
    }
    patch.frameDesign = setExplicitLogoSize(preserved.fields ? { ...preserved, fields: [...preserved.fields] } : preserved, edit.frame);
    if (isInstantFrame(edit.frame)) patch.frameDesign.fit = 'photo';
  }
  return patch;
}

function sameOutputSize(current: FrameOutput | undefined, next: StoredFrameOutput) {
  if (current?.mode === 'ratio' && next.mode === 'ratio') {
    const previous = current.width * next.height;
    const applied = next.width * current.height;
    return Math.abs(previous - applied) <= Number.EPSILON * Math.max(previous, applied);
  }
  return current?.mode === 'print' && next.mode === 'print'
    && current.widthMm === next.widthMm && current.heightMm === next.heightMm && current.dpi === next.dpi;
}

function PhotoCaption({ edit, update }: Pick<FrameControlsProps, 'edit' | 'update'>) {
  const field = useFrameTextInput(edit, 'caption', edit.caption, caption => update({ caption }));
  const id = useId();
  return <div className="frame-style-place">
    <label className="caption-label" htmlFor={id}>{edit.frame === 'magazine' ? '표지 제목' : '지명·문구'} · 이 사진만
      <input {...field.input} id={id} type="text" placeholder={edit.frame === 'magazine' ? '표지 제목' : '예: TOKYO'}
        aria-describedby={field.error ? id + '-error' : undefined} />
    </label>
    {field.error && <p className="frame-warning" role="status" id={id + '-error'}>{field.error}</p>}
    {field.recover && <button type="button" className="frame-action" onClick={field.recover}>문구의 제어 문자 제거</button>}
  </div>;
}

export function FrameControls({ edit, update, metadata, photoSize, preview, openExport, footerEditor, openFrameBatch, openCaptureBatch, navigation }: FrameControlsProps) {
  const id = useId();
  const viewId = `${id}-view`;
  const options = useRef<HTMLDivElement>(null);
  const enabled = edit.frame !== 'none';
  const editingPosition = enabled && !!footerEditor;
  const inspectorProps = isValidElement<ComponentProps<typeof FooterStyleControls>>(footerEditor) ? footerEditor.props : undefined;
  const positionSelection = editingPosition ? inspectorProps?.selected : undefined;
  const blockLayout = preview?.footerLayout;
  const measuredBlockHeight = blockLayout?.captureBlockBounds && blockLayout.captureBlockArea?.height
    ? 100 * blockLayout.captureBlockBounds.height / blockLayout.captureBlockArea.height : undefined;
  const [localView, setLocalView] = useState<FrameView>('shape');
  const view = navigation?.view ?? localView;
  const setView = navigation?.setView ?? setLocalView;
  const paper = isBorder(edit.frame);
  function hasSavedFrame(key: BorderStyle | InfoBar) {
    const design = edit.frameDesign;
    return !!(design?.frameMemory?.[key] || design?.studio?.[key] || design?.footerHeights?.[key] !== undefined
      || (key === 'instant' && design?.instantFooterHeight !== undefined));
  }
  const [lastBorder, setLastBorder] = useState<BorderStyle>(() =>
    (['white', 'gallery', 'instant'] as const).find(hasSavedFrame) ?? 'white');
  const [lastBar, setLastBar] = useState<InfoBar>(() =>
    hasSavedFrame('exif-bar') && !hasSavedFrame('split-signature') ? 'exif-bar' : 'split-signature');
  useLayoutEffect(() => {
    if (isBorder(edit.frame)) setLastBorder(edit.frame);
    if (isInfoBar(edit.frame)) setLastBar(edit.frame);
  }, [edit.frame]);
  const designed = isDesignedFrame(edit.frame);
  const solver = usesSolverLayout(edit);
  const canUseNewLayout = isSolverFrame(edit.frame) && !solver;
  const magazine = edit.frame === 'magazine';
  const social = isSocialFrame(edit.frame);
  const captionLabel = magazine ? '표지 제목' : social ? '지역·문구'
    : !solver && edit.frame === 'split-signature' && edit.frameDesign?.footerLayout !== undefined ? '지역·문구' : '프레임 문구';
  const margins = frameMargins(edit);
  const sideNames = { top: '위', left: '왼쪽', right: '오른쪽' };
  const infoEdit = capturePanelEdit(edit);
  const selectedValues = designOptions(infoEdit).fields;
  const caption = useFrameTextInput(edit, 'caption', edit.caption, value => update({ caption: value }));
  const captionFont = edit.captionFont ?? 'sans';
  const design = designOptions(edit);

  useLayoutEffect(() => {
    options.current?.closest('.panel-content')?.scrollTo({ top: 0 });
  }, [view, positionSelection]);

  const { picker, cardsOpen, setCardsOpen, notes } = useFrameStyleThumbnails(view, { edit, metadata, photoSize, preview });

  const [candidate, compare] = useState<{ frame: FrameKind; label: string; view: FrameView }>();
  const outputPanel = useRef<HTMLDivElement>(null);
  const outputPending = () => !!outputPanel.current?.querySelector('[data-output-pending]');
  const output = edit.frameOutput;
  const aspect = output?.mode === 'print' ? output.widthMm / output.heightMm : output && output.width / output.height;
  const relativeWidth = photoSize && aspect ? photoSize.width / photoSize.height / aspect : 1;
  const bounds = blockLayout?.photoBounds;
  const coverage = bounds ? Math.min(bounds.width, bounds.height) : Math.min(relativeWidth, 1 / relativeWidth);
  const compareMargins = view === 'output' && coverage <= .7 && !preview?.error && edit.frame !== 'blurred-print'
    && !(isInstantFrame(edit.frame) && design.fit === 'cover');
  const enlarged = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (candidate?.view !== view || !(compareMargins || (cardsOpen && view === 'shape'))) {
      compare(undefined);
      return;
    }
    const target = enlarged.current;
    const src = preview?.image;
    if (!candidate || !target || !src || !photoSize) return;
    let active = true;
    target.width = target.height = 0;
    const { frame } = candidate;
    const patch = frame === edit.frame ? {} : selectFrame(edit, frame);
    const timer = window.setTimeout(() => {
      void loadImage(src).then(async image => {
        if (!active) return;
        const result = await renderFrameCard(image, photoSize, { ...edit, ...patch }, metadata);
        try {
          if (!active) return;
          target.width = result.canvas.width;
          target.height = result.canvas.height;
          target.getContext('2d')?.drawImage(result.canvas, 0, 0);
        } finally { result.canvas.width = result.canvas.height = 0; }
      }).catch(() => { if (active) target.width = target.height = 0; });
    }, 90);
    return () => { active = false; window.clearTimeout(timer); };
  }, [candidate, cardsOpen, compareMargins, view, preview?.image, photoSize?.width, photoSize?.height, edit, metadata]);

  function compareEvents(frame: FrameKind, label: string) {
    if (!compareMargins && (frame === 'none' || !cardsOpen || view !== 'shape')) return {};
    const show = () => compare({ frame, label, view });
    return { onMouseEnter: show, onFocus: show, onBlur: () => compare(undefined),
      onMouseLeave: () => compare(undefined),
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); compare(undefined); }
      } };
  }

  function choose(frame: FrameKind) {
    compare(undefined);
    if (frame !== edit.frame) update(selectFrame(edit, frame));
  }

  function enableNewFrameLayout() {
    update({ frameDesign: { ...edit.frameDesign, layoutRevision: 1 } });
  }

  function applyOutput(output?: FrameOutput) {
    if (!output || output.mode === 'matte') {
      update({ frameOutput: output });
      return;
    }
    const { coverAnchor: _coverAnchor, ...sizeAndColors } = output;
    const coverAnchor = sameOutputSize(edit.frameOutput, output) ? edit.frameOutput?.coverAnchor : magazine ? 'photo' : undefined;
    update({ frameOutput: coverAnchor ? { ...sizeAndColors, coverAnchor } : sizeAndColors });
  }

  function navigateViews(event: KeyboardEvent<HTMLButtonElement>, current: FrameView) {
    const index = frameViewKeys.indexOf(current);
    const last = frameViewKeys.length - 1;
    let next: FrameView;
    switch (event.key) {
      case 'ArrowLeft': next = frameViewKeys[index === 0 ? last : index - 1]; break;
      case 'ArrowRight': next = frameViewKeys[index === last ? 0 : index + 1]; break;
      case 'Home': next = frameViewKeys[0]; break;
      case 'End': next = frameViewKeys[last]; break;
      default: return;
    }
    event.preventDefault();
    setView(next);
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`button[value="${next}"]`)?.focus();
  }

  function goToContent(field: string) {
    revealFrameControl(options.current?.querySelector<HTMLInputElement>(`[data-frame-input="${field}"]`), setView);
  }

  const designValues = frameMetadataState(infoEdit, metadata);
  const currentInformation = availableInformation(infoEdit, metadata);
  const unavailable = frameContent(infoEdit, metadata).missingFields;
  const missingOrder = ['camera', 'lens', 'date', ...unavailable.filter(field => field !== 'camera' && field !== 'lens' && field !== 'date')] as const;
  const informationNotices = [
    ...currentInformation.filter(field => !selectedValues.includes(field)).map(field => ({ field, missing: false,
      text: `${informationLabels[field]} 숨김`, label: '표시', action: () => update({ frameDesign: { ...infoEdit.frameDesign, fields: [...selectedValues, field] } }),
    })),
    ...missingOrder.filter(field => unavailable.includes(field)).map(field => {
      const key = field === 'focalLength' && design.focalLength === 'equivalent' ? 'focalLength35mm' : field;
      const cleared = key !== 'film' && designValues?.[key].manual;
      const reason = cleared ? '직접 비움' : field === 'focalLength' && design.focalLength === 'equivalent' ? '35mm 환산값 없음' : '정보 없음';
      return { field, missing: true, text: `${informationLabels[field]} · ${reason}`, label: cleared ? '확인' : '직접 입력', action: () => goToContent(key) };
    }),
  ];
  const emptyFrame = !!preview && !preview.error && !preview.lines.length;
  const [firstNotice] = informationNotices;
  const showFirstNotice = !!firstNotice && (!emptyFrame || !firstNotice.missing);
  const otherNotices = showFirstNotice ? informationNotices.slice(1) : informationNotices;
  const captureStatus = metadata?.status !== 'present' && !currentInformation.length
    ? !metadata ? '작업에 보관된 촬영 정보가 없습니다.'
      : metadata.status === 'unreadable' ? '원본의 촬영 정보를 읽지 못했습니다.' : '원본에 표시할 촬영 정보가 없습니다.'
    : undefined;
  const noticeRow = ({ field, text, label, action }: typeof informationNotices[number]) => <li key={field}>
    <span>{text}</span><button type="button" className="frame-action" aria-label={`${text} · ${label}`} onClick={action}>{label}</button>
  </li>;

  const footerHeight = activeFrameFooterHeight(edit);
  const actualHeight = preview?.footerHeightPercent;
  const legacyHeight = edit.frame === 'instant' ? edit.frameDesign?.instantFooterHeight : undefined;
  const footerMinimum = Math.ceil((preview?.minFooterHeightPercent ?? 0) * 10) / 10;
  function changeFooterHeight(value?: number) {
    const patch = footerHeightPatch(edit, value);
    if (patch.frameDesign && !Object.keys(patch.frameDesign).length) patch.frameDesign = undefined;
    update(patch);
  }

  function changeMargins(next: typeof margins) {
    // A legacy mat can have a bottom height beyond the 40% limit of independent margins.
    const preserveBottom = next.bottom > 40 && footerHeight === undefined && legacyHeight === undefined;
    update({ ...(preserveBottom ? footerHeightPatch(edit, next.bottom) : {}),
      frameMargins: { ...next, bottom: Math.min(40, next.bottom) } });
  }
  const directAlignment = paper || isInfoBar(edit.frame);
  const printAlignment = directAlignment ? studioOptions(edit).printAlign : undefined;
  function alignPlacedCaption(alignment: DesignFrameSettings['captionAlign'], patch: Partial<DesignFrameSettings>) {
    // An explicit placement otherwise masks both alignment controls. Keep its vertical position.
    const point = solver && isSolverFrame(edit.frame) && edit.frameDesign?.regionPositions?.[edit.frame]?.caption;
    if (!point || !directAlignment) return update(patch);
    const x = alignment === 'left' ? .025 : alignment === 'right' ? .975 : .5;
    return update({ ...patch, frameDesign: withFooterPositions({ ...edit, ...patch }, { caption: { x, y:point.y } }) });
  }
  function alignFrame(printAlign?: typeof printAlignment) {
    // A deliberate frame alignment also replaces a separate caption alignment.
    alignPlacedCaption(printAlign, { ...studioPatch(edit, { printAlign }), captionAlign: undefined });
  }
  const [separateMargins, setSeparateMargins] = useState(false);
  const sidesEqual = margins.top === margins.left && margins.top === margins.right;
  const linked = sidesEqual && !separateMargins;
  function changeLinkedMargins(value: number) {
    // A plain border can keep using its original width field. Preserve independent bottom measurements.
    const uniform = sidesEqual && margins.bottom === margins.top;
    if (edit.frame === 'white' && !solver && uniform && value >= 2 && value <= 14) {
      update({ frameWidth: value, ...(edit.frameMargins && { frameMargins: undefined }) });
      return;
    }
    changeMargins({ top: value, left: value, right: value, bottom: uniform ? value : margins.bottom });
  }
  function toggleLinkedMargins() {
    if (!linked && !sidesEqual) changeLinkedMargins(margins.top);
    setSeparateMargins(linked);
  }
  const linkButton = <button type="button" className="frame-margin-link" aria-label="위·좌우 여백 연결"
    title={linked ? '연결 해제하고 위·좌우 여백 따로 조절' : '위 여백에 맞춰 좌우 여백 연결'}
    aria-pressed={linked} onClick={toggleLinkedMargins}>
    {linked ? <Link2 size={16} aria-hidden="true" /> : <Unlink2 size={16} aria-hidden="true" />}
  </button>;
  function dimensionRow(name: string, label: string, value: number, max: number, change: (value: number) => void,
    action?: ReactNode) {
    const sliderId = `${id}-${name}`;
    return <div className="frame-dimension" key={name}>
      <div><label htmlFor={sliderId}>{label}</label>{action}</div>
      <input id={sliderId} type="range" aria-label={label} min={0} max={max} step={0.1}
        value={Math.min(max, value)} aria-valuetext={`${Math.round(value * 10) / 10}%`}
        aria-describedby={`${id}-footer-height-help`} data-frame-control={name}
        onChange={event => change(Number(event.target.value))} />
      <span className="frame-percent-input">
        <FramePercentInput label={label + ' 직접 입력'} value={value} max={max} onCommit={change} />%
      </span>
    </div>;
  }
  const heightValue = footerHeight ?? actualHeight ?? legacyHeight ?? (solver || !designed ? margins.bottom : design.footerHeight);
  const adjustments = enabled && !magazine && !social && <div className="frame-footer-height frame-adjustments">
    {paper && (linked
      ? dimensionRow('width', '프레임 여백', margins.top, 40, changeLinkedMargins, linkButton)
      : (['top', 'left', 'right'] as const).map(side =>
        dimensionRow('margin-' + side, sideNames[side] + ' 여백', margins[side], 40,
          value => changeMargins({ ...margins, [side]: value }), side === 'top' ? linkButton : undefined)))}
    {dimensionRow('footer-height', '하단 높이', heightValue, 100, changeFooterHeight)}
    <div className="frame-dimension-note">
      <small className="frame-field-help" id={`${id}-footer-height-help`}>
        사진 짧은 변 기준
        {footerHeight === undefined && (legacyHeight === undefined ? ' · 자동' : ' · 기존 설정')}
        {footerHeight !== undefined && actualHeight !== undefined && actualHeight > footerHeight + .15
          && ` · 내용에 맞춰 ${Math.round(actualHeight * 10) / 10}% 적용`}
        {footerMinimum > 0 && ` · 현재 내용 기준 최소 ${footerMinimum}%`}
      </small>
      {(footerHeight !== undefined || legacyHeight !== undefined) &&
        <button type="button" className="frame-height-reset" onClick={() => changeFooterHeight()}>기본 높이</button>}
    </div>
    {directAlignment && <div className="frame-align-row">
      <span>글자 정렬</span>
      <div className="frame-segments" role="group" aria-label="프레임 글자 정렬">
        <button type="button" aria-label="프레임 기본 정렬 복원" title="프레임 기본 정렬 복원"
          aria-pressed={!printAlignment} onClick={() => alignFrame()}>기본</button>
        {alignments.map(({ key, label, Icon }) =>
          <button type="button" key={key} aria-label={`프레임 ${label} 정렬`} title={label + ' 정렬'}
            aria-pressed={printAlignment === key} onClick={() => alignFrame(key)}>
            <Icon size={16} aria-hidden="true" />
          </button>)}
      </div>
    </div>}
  </div>;

  function openFooterHeight() {
    revealFrameControl(options.current?.querySelector<HTMLElement>('[data-frame-control="footer-height"]'), setView);
  }

  const captionControls = (
    <div className="frame-caption-input">
      <div className="frame-caption-heading">
        <label htmlFor={`${id}-caption`}>{captionLabel}</label>
        <span id={`${id}-caption-count`}>{caption.input.value.length} / {caption.input.maxLength}</span>
      </div>
      <div className="caption-label">
        <input {...caption.input} id={`${id}-caption`} type="text" aria-label={captionLabel} data-frame-input="caption"
          placeholder={magazine ? '예: 서울의 밤' : captionLabel === '지역·문구' ? '예: TOKYO' : '예: 빛이 머문 오후 · Last Light'}
          style={{ fontFamily: captionFontFamily(captionFont) }}
          aria-describedby={`${id}-caption-count${caption.error ? ` ${id}-caption-error` : ''}`} />
      </div>
      {caption.error && <p className="frame-warning" role="status" id={`${id}-caption-error`}>{caption.error}</p>}
      {caption.recover && <button className="frame-action" type="button" onClick={caption.recover}>문구의 제어 문자 제거</button>}
    </div>
  );
  const formatting = (
    <section className="frame-caption-format" aria-label="정렬·글자 크기">
      <div className="caption-alignment"><span>정렬</span><div role="group" aria-label="문구 정렬">
        {alignments.map(({ key, label, Icon }) =>
          <button type="button" key={key} aria-label={`문구 ${label} 정렬`} aria-pressed={(edit.captionAlign ?? printAlignment ?? (solver || designed ? undefined : 'center')) === key}
            onClick={() => alignPlacedCaption(key, { captionAlign: key })}><Icon size={17} aria-hidden="true" /></button>)}
      </div></div>
      {(solver || designed || printAlignment) && <button type="button" className="frame-action frame-alignment-default" aria-pressed={edit.captionAlign === undefined}
        onClick={() => alignPlacedCaption(printAlignment, { captionAlign: undefined })}>프레임 기본 정렬</button>}
      {designed && !solver && <details className="context-help">
        <summary>기본 정렬과 직접 정렬의 차이</summary>
        {edit.frame === 'split-signature'
          ? <p>직접 정렬은 제목과 촬영값 묶음에 적용됩니다. 카메라·렌즈·작가명은 프레임의 좌우 배치를 따릅니다.</p>
          : <p>기본 정렬은 프레임에 맞게 촬영 정보와 로고·이름을 배치합니다. 직접 정렬은 글자에 적용됩니다.</p>}
      </details>}
      <div className="frame-type-size">
        <label>공통 글자 크기
          <FramePercentInput label="공통 글자 크기 직접 입력" value={edit.captionSize ?? 100} step={1}
            min={frameStyleSizeMin} max={frameStyleSizeMax} onCommit={captionSize => update({ captionSize })} />%
        </label>
        <input id={`${id}-size`} type="range" aria-label="문구 크기" aria-valuetext={`${edit.captionSize ?? 100}%`}
          min={frameStyleSizeMin} max={frameStyleSizeMax} step={1} value={edit.captionSize ?? 100} onChange={event => update({ captionSize: Number(event.target.value) })} />
      </div>
    </section>
  );

  const captionSettings = enabled && (<section className="frame-caption-section" aria-label="프레임 문구 편집">
      <fieldset className="frame-caption-fonts">
        <legend>공통 글꼴</legend>
        <div className="frame-font-grid">
          {(Object.keys(captionFonts) as CaptionPreset[]).map(key => {
            const font = captionFonts[key];
            return <label key={key}>
              <input type="radio" name={`${id}-font`} value={key} checked={captionFont === key} aria-label={font.label}
                onChange={() => update({ captionFont: key })} />
              <span className="frame-font-sample" aria-hidden="true" style={{ fontFamily: font.family }}><span lang="ko">한글</span>{' '}<span lang="en">Aa</span></span>
              <span>{font.label}</span>
            </label>;
          })}
        </div>
      </fieldset>
      <InstalledCaptionFonts value={captionFont} caption={edit.caption} onSelect={font => update({ captionFont:font })}/>
      {formatting}
    </section>);

  const framePreview = <>
    {enabled && <details className="frame-design-section frame-surface-summary" aria-label="이미지에 표시" open={preview?.error ? true : undefined}>
      <summary>표시할 내용{preview?.lines.length ? ` · ${preview.lines.length}줄` : ''}</summary>
      {preview?.error ? <div className="frame-recovery">
        <p className="frame-warning" role="status">{preview.error}</p>
        {preview.footerOverflow && <button type="button" className="frame-action"
          onClick={openFooterHeight}>하단 높이 조절</button>}
      </div>
        : !preview ? <p className="control-note">화면 맞춤의 편집 결과에서 표시 내용을 확인할 수 있습니다.</p>
          : preview.lines.length || preview.logo || design.palette ? <div className="frame-text-preview">
            {preview.lines.map((line, index) => <p key={index} style={{ textAlign: line.align === 'right' ? 'right' : line.align === 'center' ? 'center' : 'left' }}>{line.text}</p>)}
            {preview.logo && <p className="frame-summary-logo">{preview.logo} 로고</p>}
            {design.palette && <p>컬러 팔레트 · {design.palette === 'chips' ? '색 조각' : '색 띠'}</p>}
          </div> : <p className="control-note">{captureStatus ?? '표시되는 문구나 촬영 정보가 없습니다.'}</p>}
      {preview && !preview.error && <>
        {showFirstNotice && <ul className="frame-information-notices">{noticeRow(firstNotice)}</ul>}
        {!!otherNotices.length && <details className="frame-information-more">
          <summary>{showFirstNotice ? '다른 촬영 정보 확인' : '촬영 정보 확인'} · {otherNotices.length}개</summary>
          <ul className="frame-information-notices">{otherNotices.map(noticeRow)}</ul>
        </details>}
      </>}
    </details>}
  </>;
  const captureReuse = <CapturePresetControls edit={edit} metadata={metadata} openCaptureBatch={openCaptureBatch} multiple={!!openFrameBatch} />;

  const border = isBorder(edit.frame) ? edit.frame : lastBorder;
  const bar = isInfoBar(edit.frame) ? edit.frame : lastBar;
  const alternateBar = bar === 'exif-bar' ? 'split-signature' : 'exif-bar';
  const currentTitle = frameTitle(edit, frameNames[edit.frame]);
  const visibleCount = !enabled ? 0 : !preview || preview.error ? undefined
    : blockLayout ? blockLayout.elements.length + Number(!!blockLayout.hasSubtitle) : preview.lines.length + Number(!!preview.logo);
  const appliedSize = !output ? '프레임 비율' : output.mode === 'print'
    ? `${output.widthMm} × ${output.heightMm} mm` : `${output.width}:${output.height}`;
  const overview = <div className="frame-overview">
    <strong>{currentTitle}</strong>
    <span>{visibleCount === undefined ? '표시 미확인' : `표시 ${visibleCount}개`}</span>
    <span>{appliedSize}</span>
  </div>;
  const comparison = <div className="frame-comparison">
    {candidate?.view === view && preview?.image && <canvas ref={enlarged} width={0} height={0} aria-label={candidate.label + ' 미리보기'} />}
    <small role="status">{candidate?.view === view ? candidate.label + ' · Enter로 적용 · Esc로 닫기' : '마우스나 Tab으로 비교하고 클릭하면 적용됩니다.'}</small>
  </div>;
  function styleButton(frame: MenuFrame, label: string) {
    const note = cardsOpen ? notes[frame] : undefined;
    const noteId = `${id}-example-${frame}`;
    return <button type="button" key={label} value={frame}
      title={styleCards[frame]} {...compareEvents(frame, label)}
      aria-label={label} aria-describedby={note ? noteId : undefined} aria-pressed={edit.frame === frame}
      onClick={() => choose(frame)}>
      <span className="frame-card-picture">{frameIcon(frame)}
        {cardsOpen && frame !== 'none' && <canvas width={0} height={0} data-frame={frame} aria-hidden="true" />}
      </span>
      <span className="frame-shape-name">{label}</span>{note && <small id={noteId}>{note}</small>}
    </button>;
  }

  const stylePicker = <section ref={picker} className="frame-style-picker" aria-label="프레임 스타일" aria-description={currentTitle}>
    <div className="frame-picker-heading">
      <h3>{Object.hasOwn(styleCards, edit.frame) ? '프레임 종류' : currentTitle}</h3>
      <div className="frame-segments" role="group" aria-label="프레임 미리보기 방식">
        <button type="button" aria-pressed={!cardsOpen} onClick={() => setCardsOpen(false)}>모양</button>
        <button type="button" aria-pressed={cardsOpen} onClick={() => setCardsOpen(true)}>사진</button>
      </div>
    </div>
    <div className="frame-style-options" role="group" aria-label="프레임 종류">
      {styleButton('none', '없음')}{styleButton(border, '테두리')}{styleButton(bar, '정보 바')}
      {styleButton('blurred-print', '흐린 배경')}{styleButton('vertical-band', '세로 띠지')}{styleButton('magazine', '잡지 표지')}
    </div>
    {cardsOpen && view === 'shape' && comparison}
  </section>;
  const studio = enabled && <StudioControls key={edit.frame} edit={edit} update={update} preview={preview} />;
  const frameAdvanced = <>
    {edit.frame === 'instant' && (canUseNewLayout
      ? <button type="button" className="frame-action" title="고정 54:86 프레임 안에 사진 전체를 표시합니다."
        onClick={enableNewFrameLayout}>고정 54:86 배치 사용</button>
      : <button type="button" className="frame-action" title="고정 54:86 배치를 해제하고 사진 비율에 맞춥니다."
        onClick={() => {
          const frameDesign: NonNullable<DesignFrameSettings['frameDesign']> = { ...edit.frameDesign };
          delete frameDesign.layoutRevision;
          update({ frameDesign: Object.keys(frameDesign).length ? frameDesign : undefined });
        }}>사진 비율 배치 사용</button>)}
    {paper && studio}
    <div className="frame-shape-actions">
      <label className="frame-design-check frame-corner-toggle">
        <input type="checkbox" checked={edit.frameDesign?.roundedCorners === true} onChange={event => {
          const frameDesign = { ...edit.frameDesign };
          if (event.target.checked) frameDesign.roundedCorners = true;
          else delete frameDesign.roundedCorners;
          update({ frameDesign: Object.keys(frameDesign).length ? frameDesign : undefined });
        }} />모서리 둥글게
      </label>
    </div>
    <div className="frame-reset">
      <button className="frame-action" type="button" aria-describedby={`${id}-reset-help`} onClick={() => {
        const patch = resetFrameLayout(edit);
        if (edit.frameDesign) patch.frameDesign = resetStudio({ ...edit, ...patch });
        update(patch);
      }}>프레임 배치·서식 초기화</button>
      <p className="control-note" id={`${id}-reset-help`}>현재 프레임의 위치와 서식, 세부 설정이 초기화됩니다.</p>
    </div>
  </>;
  const useNewLayout = canUseNewLayout && <button type="button" className="frame-action layout-switch"
    title="사진 정보는 유지하고 글과 로고를 각 칸의 기본 위치에 배치합니다."
    onClick={enableNewFrameLayout}>새 배치 사용</button>;
  const position = !enabled ? <div className="placement-empty">
    <p>먼저 프레임을 선택하세요.</p>
    <button type="button" className="frame-action" onClick={() => setView('shape')}>프레임 선택</button>
  </div> : <>
    {blockLayout?.elements.length ? footerEditor : <div className="placement-empty">
      <p>먼저 배치할 내용을 추가하세요.</p>
      <button type="button" className="frame-action" onClick={() => setView('capture')}>촬영 정보 입력</button>
      <button type="button" className="frame-action" onClick={() => setView('content')}>글·로고 추가</button>
    </div>}
    {useNewLayout}
  </>;

  const returnTo = useRef<string | undefined>(undefined);
  const [field, setField] = useState('camera');
  useLayoutEffect(() => {
    if (view === 'placement' || !returnTo.current) return;
    const input = options.current?.querySelector<HTMLInputElement>('[data-frame-input="' + returnTo.current + '"]');
    returnTo.current = undefined;
    if (input) window.requestAnimationFrame(() => input.focus({preventScroll: true}));
  }, [view]);
  function placeElement(key: string) {
    returnTo.current = key;
    setView('placement');
    window.requestAnimationFrame(() => {
      const handle = document.querySelector<HTMLButtonElement>('.frame-footer-hit[data-frame-element="' + key + '"]');
      handle?.click();
      handle?.focus({ preventScroll: true });
    });
  }
  const sourceField = view === 'content' ? 'caption' : field;
  const activeText = blockLayout?.elements.find(e => e.id === sourceField && e.text);
  return <div className="frame-controls frame-workspace" onFocusCapture={event => {
    const key = (event.target as HTMLElement).dataset.frameInput;
    if (key && ['camera', 'lens', 'film'].includes(key)) setField(key);
  }}>
    {!navigation && <div className="frame-view-switch" role="tablist" aria-label="프레임 설정 구역">
      {frameViews.map(([key, label]) => <button key={key} type="button" value={key} id={`${viewId}-tab-${key}`}
        role="tab" className="frame-action" tabIndex={view === key ? 0 : -1} aria-selected={view === key}
        aria-controls={`${viewId}-${key}`} onClick={() => setView(key)} onKeyDown={event => navigateViews(event, key)}>{label}</button>)}
    </div>}
    <div className="frame-edit-sections" ref={options}>
      {view !== 'shape' && view !== 'output' && overview}
      {(view === 'capture' || view === 'content') && activeText &&
        <button className="frame-action frame-quick-place" type="button" onClick={() => placeElement(activeText.id)}>
          이 글자 배치 · {activeText.text}</button>}
      <DesignControls edit={edit} update={update} metadata={metadata} photoSize={photoSize} measuredBlockHeight={measuredBlockHeight}
        blockLayout={blockLayout} embedded={!!navigation}
        view={view} viewId={viewId} appearance={<>{stylePicker}{magazine &&
          <button type="button" className="frame-action" onClick={() => goToContent('caption')}>{edit.caption.trim() ? '표지 제목 편집' : '표지 제목 입력'}</button>
        }{adjustments}
          <StyleLibraryControls edit={edit} update={update} editingPosition={editingPosition} openFrameBatch={enabled ? openFrameBatch : undefined}
            photoCaption={enabled && view === 'shape' && <PhotoCaption edit={edit} update={update} />} />
          {!paper && enabled && <details key={edit.frame} className="frame-design-section">
            <summary>{magazine ? '표지 제목·부제목·여백' : edit.frame === 'blurred-print' ? '흐림·여백·경계선'
              : edit.frame === 'vertical-band' ? '띠지 위치·색상' : '로고 간격·구분선·배경색'}</summary>
            {studio}
            {isInfoBar(edit.frame) && edit.frameDesign?.frameMemory?.[alternateBar] &&
              <button type="button" className="frame-action" onClick={() => choose(alternateBar)}>
                이전 정보 바 설정 불러오기
              </button>}
          </details>}
        </>} advanced={frameAdvanced} advancedLabel={paper ? '사용자 설정' : undefined}
        caption={enabled ? captionControls : undefined} formatting={captionSettings} position={position}
        afterRoll={framePreview} afterCapture={captureReuse} openCaptureBatch={openFrameBatch ? openCaptureBatch : undefined} allowRoll={!!openFrameBatch} />
    </div>
    <div ref={outputPanel} id={`${viewId}-output`} role={navigation ? undefined : 'tabpanel'} aria-labelledby={navigation ? undefined : `${viewId}-tab-output`} data-frame-view="output" hidden={view !== 'output'}>
      {view === 'output' && overview}
      {compareMargins && <div className="frame-margin-compare" role="group" aria-label="넓은 여백 비교">
        <div className="frame-margin-actions">
          <button type="button" className="frame-action" {...compareEvents('blurred-print', '흐린 배경')}
            onClick={() => { if (!outputPending()) choose('blurred-print'); }}>흐린 배경으로 변경</button>
        </div>
        {comparison}
      </div>}
      <OutputControls value={edit.frameOutput} onApply={applyOutput} openExport={openExport} />
    </div>
  </div>;
}
