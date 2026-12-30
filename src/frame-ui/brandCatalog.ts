import type { DesignFrameSettings, FrameKind } from './settings';
export const brandIds = [
  'canon', 'nikon', 'sony', 'fujifilm', 'leica', 'hasselblad', 'ricoh',
  'pentax', 'panasonic', 'lumix', 'om-system', 'olympus', 'sigma',
] as const;

// Keep the original IDs so projects created before folder-based logos can still open.
type LegacyId = typeof brandIds[number];
export type BrandId = LegacyId | `local:${string}`;
export type Brand = { id: BrandId; label: string; url: string; width: number; height: number;
  monochrome: boolean; neutralMonochrome: boolean };
export let brandCatalog: readonly Brand[] = [];
export function replaceBrands(next: readonly Brand[]) { brandCatalog = next; }

export function frameLogoKey(frame: FrameKind) {
  return frame === 'white' ? 'whiteLogo' : frame === 'instant' ? 'instantLogo' : 'logo';
}

// Older presets can still contain "auto". Only an explicit file ID selects a logo.
export function frameLogoId(edit: DesignFrameSettings) {
  const id = edit.frameDesign?.[frameLogoKey(edit.frame)];
  return edit.frame === 'none' || !id || id === 'auto' ? 'none' : id;
}

export function selectedLogo(edit: DesignFrameSettings) {
  const id = frameLogoId(edit);
  return brandCatalog.find(brand => brand.id === id);
}

const normal = (name: string) => name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
const validName = (name: string) => name.length <= 64 && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&()_+-]*$/u.test(name)
  && !name.includes('..') && !name.endsWith('.');

export function logoId(name: string): BrandId | undefined {
  const key = normal(name);
  if (!validName(key) || /[\p{Cc}\p{Cf}]/u.test(name)) return;
  return brandIds.find(id => id === key || id.replaceAll('-', ' ') === key)
    ?? makeAliases.find(([, aliases]) => aliases.includes(key.replace(/[.,]/g, '')))?.[0]
    ?? `local:${key}`;
}

export function validLocalLogo(id: unknown): id is `local:${string}` {
  return typeof id === 'string' && id.startsWith('local:') && logoId(id.slice(6)) === id;
}

export function missingLogo(id?: string) {
  return id && id !== 'auto' && id !== 'none' && !brandCatalog.some(item => item.id === id)
    ? id.replace(/^local:/, '') : undefined;
}

const makeAliases: readonly [BrandId, readonly string[]][] = [
  ['canon', ['canon', 'canon inc']],
  ['nikon', ['nikon', 'nikon corporation']],
  ['sony', ['sony', 'sony corporation', 'sony imaging products & solutions inc']],
  ['fujifilm', ['fujifilm', 'fujifilm corporation', 'fuji photo film co ltd']],
  ['leica', ['leica', 'leica camera ag']],
  ['hasselblad', ['hasselblad', 'victor hasselblad ab']],
  ['ricoh', ['ricoh', 'ricoh company ltd', 'ricoh imaging', 'ricoh imaging company ltd']],
  ['pentax', ['pentax', 'pentax corporation', 'pentax ricoh imaging co ltd', 'pentax ricoh imaging company ltd']],
  ['panasonic', ['panasonic', 'panasonic corporation', 'matsushita electric industrial co ltd']],
  ['lumix', ['lumix']],
  ['om-system', ['om system', 'om digital solutions', 'om digital solutions corporation']],
  ['olympus', ['olympus', 'olympus corporation', 'olympus imaging corp', 'olympus optical co ltd']],
  ['sigma', ['sigma', 'sigma corporation']],
];
