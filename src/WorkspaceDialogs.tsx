import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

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
      <p>확대한 사진은 끌어서 이동하세요. 사진 1:1에서는 방향키도 쓸 수 있습니다.</p>
      <h3>프레임과 배치</h3>
      <p>사진을 열기 전에 정한 배치는 처음 여는 사진에 모두 적용됩니다. 프레임 탭에서 ‘사진’을 누르면 각 프레임을 내 사진으로 비교할 수 있습니다.</p>
      <p>표시 탭에서 촬영 정보와 문구를 입력하세요. 로고는 PNG를 등록한 뒤 선택합니다. 배치 탭에서 글이나 로고를 끌거나 방향키로 옮기세요.</p>
      <h3>여러 장 편집하기</h3>
      <p>모아보기에서 Shift를 누른 채 연속된 사진을 선택하세요. 프레임 → 내 프레임 스타일 → 프레임 일괄 적용에서 같은 배치를 복사할 수 있습니다.</p>
      <p>‘선택한 완성본 모아보기’를 누르면 고른 사진이 내보내기 창에서 선택됩니다. 일괄 적용 알림에서는 변경한 사진만 미리 볼 수 있습니다.</p>
      <h3>저장하기</h3>
      <p>출력 탭에서 비율과 여백을 정하세요. 내보내기에서 한 장은 JPEG·PNG로, 여러 장은 ZIP으로 받습니다.</p>
      <p>사진은 이 기기에서 처리됩니다. 새로고침하거나 탭을 닫으면 사진과 편집 이력이 사라집니다.</p>
    </div>
  </Dialog>;
}
