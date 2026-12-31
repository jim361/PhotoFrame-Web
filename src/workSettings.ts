import { frameStyleSizeMax, frameStyleSizeMin, validCaptionFont } from './frameText.ts';
import { inspectPrintOutput, validFrameOutput } from './frame-ui/output.ts';
import { isDesignedFrame, validFrameDesign, validFrameMargins } from './frame-ui/settings.ts';
import type { BrandId } from './frame-ui/brandCatalog.ts';
import { logoReferences } from './logoImpact.ts';
import { maxSourceBytes } from './imagePreflight.ts';
import { sourceFile, type Session, type RestoreSettings } from './session.ts';
import type { Photo } from './photos.ts';

type Edit = Photo['edit'];
type Library = readonly { brand: { id: BrandId }; file: File }[];
const format = 'PhotoFrame-Web-settings';
const maxSize = 4 * 1024 * 1024;
const maxCount = 512;
const invalid = () => new Error('작업 설정 파일의 형식이나 값이 올바르지 않습니다. Web에서 받은 원래 파일을 선택하세요.');
const mismatch = () => new Error('설정과 원본이 일치하지 않습니다. 저장 당시와 같은 사진만 모두 열어 주세요.');
const duplicate = () => new Error('중복 원본의 수가 설정과 다릅니다. 같은 내용의 사진은 한 번씩만 열어 주세요.');
const isDigest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const text = (value: unknown) => typeof value === 'string' && value.length <= 40 && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value);

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
    && Object.keys(value).every(key => keys.includes(key));
}

function validEdit(value: unknown): value is Edit {
  if (!fields(value, ['frame','frameWidth','frameMargins','frameOutput','frameDesign','caption','captionFont',
    'captionSize','captionAlign','captureFields','filmName'])) return false;
  const { frame, frameWidth, frameMargins, frameOutput, frameDesign, caption, captionFont, captionSize,
    captionAlign, captureFields, filmName } = value;
  return typeof frame === 'string' && (['none','white','instant'].includes(frame) || isDesignedFrame(frame))
    && typeof frameWidth === 'number' && frameWidth >= 2 && frameWidth <= 14
    && text(caption) && (filmName === undefined || text(filmName))
    && (captionFont === undefined || validCaptionFont(captionFont))
    && (captionSize === undefined || (typeof captionSize === 'number' && captionSize >= frameStyleSizeMin && captionSize <= frameStyleSizeMax))
    && (captionAlign === undefined || captionAlign === 'left' || captionAlign === 'center' || captionAlign === 'right')
    && (captureFields === undefined || (Array.isArray(captureFields) && captureFields.length <= 4
      && new Set(captureFields).size === captureFields.length
      && captureFields.every(field => ['date','camera','lens','settings'].includes(field))))
    && (frameMargins === undefined || validFrameMargins(frameMargins))
    && (frameOutput === undefined || (validFrameOutput(frameOutput, false)
      && (frameOutput.mode !== 'print' || !inspectPrintOutput(frameOutput).warning)))
    && (frameDesign === undefined || validFrameDesign(frameDesign));
}

async function digest(file: File, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!globalThis.crypto?.subtle) throw new Error('이 환경에서는 원본 일치 여부를 확인할 수 없습니다.');
  if (!file.size || file.size > maxSourceBytes) throw mismatch();
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  signal.throwIfAborted();
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function fingerprints(photos: Photo[], signal: AbortSignal) {
  const ids: string[] = [];
  for (const photo of photos) {
    const file = sourceFile(photo);
    if (!file) throw new Error('원본 정보를 확인할 수 없습니다. 사진을 다시 열어 주세요.');
    const id = await digest(file, signal);
    ids.push(id);
  }
  return ids;
}

// Include every referenced logo, even for inactive frames. A same-name PNG
// registered in a later session must never silently change the composition.
async function logoDigests(edits: Edit[], library: Library, signal: AbortSignal) {
  const ids = new Set(edits.flatMap(edit => [...logoReferences(edit)]));
  const hashes: string[] = [];
  for (const id of [...ids].sort()) {
    const entry = library.find(item => item.brand.id === id);
    if (!entry) throw new Error('먼저 사용 권한이 있는 원래 로고 PNG를 등록하세요. ' + id.replace(/^local:/, ''));
    hashes.push(await digest(entry.file, signal));
  }
  return hashes;
}

function checkSize(file: Blob) {
  if (!file.size || file.size > maxSize) throw new Error('작업 설정 파일은 비어 있지 않은 4MiB 이하 파일이어야 합니다.');
}

export async function exportSettings(state: Session, library: Library, signal: AbortSignal) {
  if (state.photos.length > maxCount) throw new Error('작업 설정은 사진 512장까지 저장할 수 있습니다.');
  const edits: Edit[] = state.photos.length ? state.photos.map(p => p.edit) : state.draft ? [state.draft] : [];
  if (!edits.length) throw new Error('저장할 사진이나 편집이 없습니다.');
  // Strip omitted optional fields before applying the same checks as on read.
  const values: Edit[] = JSON.parse(JSON.stringify(edits));
  if (!values.every(validEdit)) throw invalid();
  const originals = await fingerprints(state.photos, signal);
  const logos = await logoDigests(values, library, signal);
  const version = new Set(originals).size === originals.length ? 1 : 2;
  const file = new Blob([JSON.stringify({ format, version, originals, logos, edits: values })], { type: 'application/json' });
  checkSize(file);
  return file;
}

export async function reconnectSettings(file: Blob, state: Session, library: Library, signal: AbortSignal): Promise<RestoreSettings> {
  checkSize(file);
  signal.throwIfAborted();
  let data: unknown;
  try {
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    data = JSON.parse(raw);
    // Only accept the writer's exact encoding. Reject duplicate keys and lossy numbers.
    if (JSON.stringify(data) !== raw) throw invalid();
  } catch { throw invalid(); }
  if (!fields(data, ['format','version','originals','logos','edits']) || data.format !== format || (data.version !== 1 && data.version !== 2)) throw invalid();
  const { originals, edits, logos } = data;
  if (!Array.isArray(originals) || originals.length > maxCount || !originals.every(isDigest)
    || !Array.isArray(edits) || edits.length !== (originals.length || 1) || !edits.every(validEdit)
    || !Array.isArray(logos) || logos.length > 32 || !logos.every(isDigest)) throw invalid();
  const multiple = new Set(originals).size !== originals.length;
  if (multiple !== (data.version === 2)) throw invalid();
  if (!multiple && originals.length !== state.photos.length) throw new Error(originals.length
    ? '저장 당시 원본 ' + originals.length + '장만 모두 열고 다시 선택하세요.'
    : '사진을 열기 전 빈 작업실에서 이 배치를 불러오세요.');
  if (state.photos.length > originals.length) throw mismatch();
  const current = await fingerprints(state.photos, signal);
  const groups = new Map<string, Edit[]>();
  originals.forEach((id, i) => {
    const group = groups.get(id) ?? [];
    group.push(edits[i]);
    groups.set(id, group);
  });
  const counts = new Map<string, number>();
  for (const id of current) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, count] of counts) {
    if (!groups.has(id)) throw mismatch();
    if (count !== 1 && count !== groups.get(id)!.length) throw duplicate();
  }
  if (counts.size !== groups.size) throw mismatch();
  // Same bytes may have several designs. Match occurrences in order if all were opened,
  // or expand a single opened original after explicit confirmation. Never guess a partial match.
  const variants: NonNullable<RestoreSettings['variants']> = [];
  const matched: Edit[] = [];
  const seen = new Map<string, number>();
  current.forEach((hash, index) => {
    const group = groups.get(hash)!;
    const position = seen.get(hash) ?? 0;
    seen.set(hash, position + 1);
    const rows = counts.get(hash) === 1 ? group : [group[position]];
    rows.forEach((edit, n) => {
      const id = n === 0 ? state.photos[index].id : crypto.randomUUID();
      variants.push({ index, id, number: position + n + 1 });
      matched.push(edit);
    });
  });
  const registered = await logoDigests(edits, library, signal);
  if (logos.length !== registered.length || logos.some((hash, i) => hash !== registered[i]))
    throw new Error('등록한 로고가 저장 당시와 다릅니다. 같은 이름과 내용의 원래 PNG를 등록하세요.');
  signal.throwIfAborted();
  return { type: 'restoreSettings', expected: state, edits: current.length ? matched : edits, ...(multiple && { variants }) };
}
