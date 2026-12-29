import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { ProofGrid } from './ProofGrid';
import type { Photo } from './photos';

function Dialog({ title, children, close }: { title:string; children:ReactNode; close:()=>void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  },[]);
  return <dialog className="web-dialog workspace-dialog" ref={ref} onCancel={close} aria-labelledby="workspace-title">
    <header><h2 id="workspace-title">{title}</h2><button aria-label="닫기" onClick={close}><X size={18}/></button></header>
    {children}
  </dialog>;
}

export function AppliedFrames({photos,close}:{photos:Photo[]; close:()=>void}) {
  return <Dialog title={'적용한 '+photos.length+'장 미리보기'} close={close}><ProofGrid photos={photos}/></Dialog>;
}

const shortcuts = [
  ['사진 열기·추가','Ctrl + O'],['이전·다음 사진','← / →'],['포인터 위치 확대·축소','Ctrl + 휠'],
  ['화면 중심 확대·축소','Ctrl + ＋ / −'],['화면 맞춤','Ctrl + 0 / 더블클릭'],['사진만 원배율로 보기','Ctrl + 1'],
  ['원본 보기','₩ 또는 ＼'],['도구 숨김·열기','F'],['실행 취소·다시 실행','Ctrl + Z / Ctrl + Shift + Z'],
  ['내보내기 설정','Ctrl + Shift + E / Ctrl + S'],['도움말 열기·창 닫기','F1 / Esc']
];
export function HelpDialog({close}:{close:()=>void}) {
  return <Dialog title="작업실 도움말" close={close}>
    <div className="help-content">
      <h3>보기와 단축키</h3>
      <dl>{shortcuts.map(([text,key])=><div key={text}><dt>{text}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl>
      <p>브라우저가 먼저 처리하는 단축키는 화면의 버튼을 이용하세요. 확대한 사진은 드래그로 이동합니다. 사진 1:1에서는 방향키도 사용할 수 있습니다. 하단 사진 목록에서 휠로 좌우로 이동합니다.</p>
      <h3>프레임과 인화</h3>
      <p>프레임 예시에서 고른 배치를 내 사진에 적용할 수 있습니다. 잡지 표지와 세로 띠지의 제목은 표시 → 글·로고에서 입력하세요. 로고는 사용 권한이 있는 PNG를 등록하세요.</p>
      <p>프레임의 사진 탭에서 여섯 가지 모양을 비교하세요. 표시에서 촬영 정보를 편집하거나 글·로고를 배치하고 하단 확대에서 확인하세요. 인화에서는 바깥 여백이 생기면 전체 보기와 인화 영역을 전환할 수 있습니다.</p>
      <h3>여러 장에 적용하고 저장하기</h3>
      <p>모아보기에서 사진을 고르세요. Shift를 누르고 선택하면 여러 장을 한 번에 고릅니다. 프레임 → 내 프레임 스타일 → 프레임 일괄 적용에서 결과를 확인할 수 있습니다. 내보내기에서 한 장은 JPEG 또는 PNG로, 여러 장은 ZIP으로 받습니다.</p>
      <h3>사진과 편집 이력</h3>
      <p>JPG와 PNG는 이 기기에서만 처리됩니다. 목록에서 사진을 빼도 원본 파일은 유지됩니다. 새로고침하거나 창을 닫으면 사진과 편집 이력이 사라지므로 먼저 내보내세요.</p>
    </div>
  </Dialog>;
}
