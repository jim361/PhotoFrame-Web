import type { BrandId } from './frame-ui/brandCatalog.ts';
import type { Photo } from './photos.ts';
import type { Session } from './session.ts';

export function logoReferences(edit: Photo['edit']) {
  const design = edit.frameDesign;
  const ids = [design?.whiteLogo, design?.instantLogo, design?.logo,
    ...Object.values(design?.frameMemory ?? {}).map(memory => memory.design?.logo)];
  return new Set(ids.filter((id): id is BrandId => !!id && id !== 'none' && id !== 'auto'));
}

export function logoImpact(state: Session | undefined) {
  const counts = new Map<BrandId, number>();
  for (const photo of state?.photos ?? []) {
    for (const id of logoReferences(photo.edit)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const draft = state?.draft && logoReferences(state.draft);
  return (id: BrandId) => {
    if (!state) return '선택한 모든 사진';
    if (draft?.has(id)) return '사진을 열기 전 배치';
    return (counts.get(id) ?? 0) + '장';
  };
}
