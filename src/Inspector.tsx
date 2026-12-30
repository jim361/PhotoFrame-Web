import { useLayoutEffect, useRef } from 'react';
import type { ComponentProps, CSSProperties, KeyboardEvent } from 'react';
import { Frame, Move, Proportions, Type } from 'lucide-react';
import { FrameControls } from './FrameControls';
import type { FrameView } from './frame-ui/DesignControls';

const tools = [
  { key:'shape', label:'프레임', title:'프레임', text:'프레임', Icon:Frame },
  { key:'display', label:'표시 내용', title:'표시 내용', text:'표시', Icon:Type },
  { key:'placement', label:'배치', title:'글·로고 배치', text:'배치', Icon:Move },
  { key:'output', label:'출력', title:'출력 설정', text:'출력', Icon:Proportions },
] as const;
const display = [['capture','촬영 정보'], ['content','글·로고']] as const;

export function Inspector({ view, setView, ...props }: ComponentProps<typeof FrameControls> & {
  view: FrameView; setView: (view: FrameView) => void;
}) {
  const recent = useRef<FrameView>('capture');
  const sections=tools;
  const active = view === 'capture' || view === 'content' ? 'display' : view;
  const index = sections.findIndex(section => section.key === active);
  useLayoutEffect(() => { if (active === 'display') recent.current = view; }, [active, view]);
  function choose(index: number) {
    const key = sections[index].key;
    const next = key === 'display' ? recent.current : key;
    setView(next);
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = sections.length - 1;
    const prev = index === 0 ? last : index - 1;
    const following = index === last ? 0 : index + 1;
    const next = ({ ArrowUp:prev, ArrowDown:following, ArrowLeft:prev, ArrowRight:following, Home:0, End:last } as Record<string,number>)[event.key];
    if (next === undefined) return;
    event.preventDefault();
    choose(next);
    document.getElementById('tab-' + sections[next].key)?.focus();
  }
  return <aside className="controls-panel" aria-label="프레임 편집">
    <div className="editor-tabs" role="tablist" aria-label="편집 도구" aria-orientation="vertical"
      style={{ '--tab-index': index } as CSSProperties}>
      {sections.map(({key,label,title,text,Icon}, i) => <button key={key} id={'tab-'+key} role="tab" aria-controls="panel" aria-label={label} title={title}
        aria-selected={active === key} tabIndex={active === key ? 0 : -1} onKeyDown={e => navigate(e,i)}
        onClick={() => choose(i)}><Icon size={18} aria-hidden="true"/><span>{text}</span></button>)}
    </div>
    <h2 className="panel-heading">{sections[index].title}</h2>
    <div className="panel-content" id="panel" role="tabpanel" aria-labelledby={'tab-'+active}>
      {active === 'display' && <div className="display-sections" role="group" aria-label="표시 내용 편집">
        {display.map(([key,label]) => <button key={key} id={'tab-'+key} aria-pressed={view === key}
          onClick={() => setView(key)}>{label}</button>)}
      </div>}
      <FrameControls {...props} navigation={{ view, setView }} />
    </div>
  </aside>;
}
