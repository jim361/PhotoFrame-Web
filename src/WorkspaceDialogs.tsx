import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { SessionContext, pendingInput } from './SessionProtection';
import { exportSettings, reconnectSettings } from './workSettings';
import { logoSnapshot, subscribeLogos } from './frame-ui/localLogos';
import { download } from './exportRender';
import type { RestoreSettings } from './session';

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

function WorkSettings() {
  const access = useContext(SessionContext);
  const state = access?.state;
  const logos = useSyncExternalStore(subscribeLogos, logoSnapshot);
  const input = useRef<HTMLInputElement>(null);
  const [running, setRunning] = useState<AbortController>();
  const [ready, setReady] = useState<RestoreSettings>();
  const [note, setNote] = useState('');
  useLayoutEffect(() => {
    setReady(undefined);
    setRunning(undefined);
  }, [state, logos]);
  useLayoutEffect(() => () => running?.abort(), [running]);
  if (!access || !state) return null;
  const blocked = access.pending || pendingInput() || logos.busy;

  async function processFile(file?: File) {
    if (!state || running || blocked) return;
    const controller = new AbortController();
    const { signal } = controller;
    setReady(undefined);
    setNote('');
    setRunning(controller);
    try {
      if (file) {
        const result = await reconnectSettings(file, state, logos.entries, signal);
        if (!signal.aborted) setReady(result);
      } else {
        const blob = await exportSettings(state, logos.entries, signal);
        if (signal.aborted) return;
        download(blob, 'PhotoFrame-settings.json');
        setNote('작업 설정 다운로드를 요청했습니다. 받은 파일을 확인하세요.');
      }
    } catch (error) {
      if (!signal.aborted) setNote(error instanceof Error && !(error instanceof DOMException)
        ? error.message : '파일을 읽거나 저장할 수 없습니다. 원본과 설정 파일을 확인하세요.');
    } finally {
      if (!signal.aborted) setRunning(undefined);
    }
  }

  return <section className="work-settings" aria-label="작업 설정 파일">
    <h3>작업 설정 파일</h3>
    <p>원본 사진·EXIF·로고 이미지는 저장하지 않습니다. 숨긴 문구와 직접 입력한 촬영 정보, 로고 이름, 원본 대조용 식별값이 포함되므로 파일을 안전하게 보관하세요.</p>
    <p>시안 512개, 설정 파일 4MiB까지 지원합니다. 같은 사진을 여러 번 열어 서로 다른 시안을 저장할 수 있습니다. 복원할 때는 원본을 한 번씩 열고 사용한 로고 PNG를 등록하세요. 사진이 없는 배치는 빈 작업실에서 불러옵니다.</p>
    <input hidden type="file" accept=".json,application/json" aria-label="작업 설정 JSON" ref={input} onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void processFile(file);
    }}/>
    <div>
      <button className="secondary-button" disabled={blocked || !!running || (!state.photos.length && !state.draft)}
        onClick={() => processFile()}>작업 설정 저장</button>
      <button className="secondary-button" disabled={blocked || !!running} onClick={() => input.current?.click()}>작업 설정 불러오기</button>
      {running && <button className="secondary-button" onClick={() => {
        running.abort();
        setRunning(undefined);
        setNote('작업 설정 처리를 취소했습니다.');
      }}>확인 취소</button>}
    </div>
    {ready && ready.expected === state && !blocked && <>
      <p role="status">{ready.variants ? '원본 대조 완료 · 시안 ' + ready.variants.length + '개를 복원합니다. 같은 사진의 시안은 저장한 순서로 연결합니다.' : state.photos.length ? '원본 ' + state.photos.length + '장이 모두 일치합니다.' : '사진이 없는 배치입니다.'} 현재 편집을 파일의 설정으로 바꿉니다. 실행 취소할 수 있습니다.</p>
      <button className="primary-button" onClick={() => {
        access.dispatch(ready);
        setReady(undefined);
        setNote('작업 설정을 적용했습니다. 내보내기 전에 표시될 내용을 확인하세요.');
      }}>확인한 설정 적용</button>
    </>}
    <p role="status">{blocked ? '편집 중인 값을 적용하거나 취소하고 로고 확인이 끝난 뒤 다시 시도하세요.'
      : running ? '이 기기에서 작업 설정과 원본을 확인하고 있습니다…' : note}</p>
  </section>;
}

export function HelpDialog({close}:{close:()=>void}) {
  return <Dialog title="작업실 도움말" close={close}>
    <div className="help-content">
      <p>새로고침하거나 탭을 닫으면 사진과 편집 이력이 사라집니다. 오프라인 HTML에 등록한 로고도 이 탭에서만 유지됩니다. 브라우저에 따라 이탈 확인이 표시되지 않을 수 있습니다.</p>
      <WorkSettings/>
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
      <p>사진은 이 기기에서 처리됩니다. ZIP당 이미지 합계가 256MiB를 넘으면 범위를 줄이거나 순번대로 나눠 받으세요. 받은 파일을 확인하면 다음 묶음을 준비합니다.</p>
    </div>
  </Dialog>;
}
