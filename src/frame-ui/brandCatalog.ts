import type { CaptureMetadata } from '../captureMetadata';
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

const ricohModels: readonly [BrandId, readonly string[]][] = [
  ['ricoh', ['GR III', 'GR IIIx']],
  ['pentax', ['K-1 Mark II', 'K-3 Mark III']],
];

const panasonicModels: readonly [BrandId, readonly string[]][] = [
  ['lumix', ['DC-S5', 'DC-S5M2', 'DC-S5M2X']],
  ['panasonic', ['AJ-PX270']],
];

const omModels: readonly [BrandId, readonly string[]][] = [
  ['om-system', ['OM-1', 'OM-1 Mark II', 'OM-5']],
  ['olympus', ['E-M1 Mark II', 'E-M1 Mark III', 'E-M1X', 'E-M5 Mark III']],
];

function modelBrand(model: string, models: readonly [BrandId, readonly string[]][]): BrandId | undefined {
  const key = model.toUpperCase().replace(/\s+/g, '');
  return models.find(([id, names]) => {
    const label = id.toUpperCase().replace(/-/g, '');
    return names.some(name => {
      const normalized = name.toUpperCase().replace(/\s+/g, '');
      return key === normalized || key === label + normalized;
    });
  })?.[0];
}

export function resolveBrand(make?: string, model?: string): BrandId | undefined {
  const key = make?.trim().toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ');
  const id = makeAliases.find(([, names]) => names.includes(key ?? ''))?.[0];
  if (!id) {
    const custom = make && logoId(make);
    return custom && brandCatalog.some(brand => brand.id === custom) ? custom : undefined;
  }
  // Shared manufacturers need an evidenced model; new models are added with source records and tests.
  if (id === 'ricoh' || id === 'pentax') return modelBrand(model ?? '', ricohModels);
  if (id === 'panasonic' || id === 'lumix') return modelBrand(model ?? '', panasonicModels);
  if (id === 'om-system' || id === 'olympus') return modelBrand(model ?? '', omModels);
  return id;
}

export function resolveCaptureBrand(metadata?: CaptureMetadata, accepted = false, manualCamera?: string): BrandId | undefined {
  if (manualCamera) {
    const value = normal(manualCamera);
    const local = brandCatalog.filter(brand => brand.id.startsWith('local:'))
      .map(brand => ({ id: brand.id, name: normal(brand.label) }))
      .filter(({ name }) => value === name || value.startsWith(name + ' '))
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (local) return local.id;
  }
  if (metadata?.review === 'scanner') {
    if (manualCamera !== undefined) {
      const label = manualCamera.trim().replace(/\s+/g, ' ');
      const lower = label.toLowerCase();
      const make = makeAliases.flatMap(([, names]) => names)
        .filter(name => lower === name || lower.startsWith(name + ' ')).sort((a, b) => b.length - a.length)[0];
      return make ? resolveBrand(make, label) : undefined;
    }
    if (!accepted) return undefined;
  }
  return resolveBrand(metadata?.details?.make, metadata?.details?.model);
}
