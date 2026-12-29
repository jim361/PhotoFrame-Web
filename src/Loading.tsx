import { LoaderCircle } from 'lucide-react';
import './loading.css';

export type ImportProgress = { phase: 'initial' | 'add' | 'done'; completed: number; total: number };

const outline = 'M38 2H64Q74 2 74 12V76Q74 86 64 86H12Q2 86 2 76V12Q2 2 12 2Z';

export function FrameMark({ percent }: { percent?: number }) {
  if (percent === undefined) return <LoaderCircle aria-hidden="true" className="spin" size={17}/>;
  return <svg className="loading-mark" viewBox="0 0 76 88" aria-hidden="true" fill="none">
    <path d={outline} stroke="var(--control-line)" strokeWidth="4" />
    <path className="loading-outline" d={outline} stroke="currentColor" pathLength={100}
      strokeDashoffset={100 - percent} strokeWidth="4" strokeLinecap="round" />
    <path className="loading-matte" d="M16 16H60V72H16ZM20 20V60H56V20Z"
      fill="currentColor" fillRule="evenodd" opacity={.46 + percent * .0054} />
  </svg>;
}

export function PhotoLoading({ phase, completed, total }: ImportProgress) {
  const label = phase === 'done' ? '사진 불러오기 완료' : phase === 'add' ? '사진 추가 중' : '사진 불러오는 중';
  return <div className={phase === 'add' ? 'toast' : 'workspace-loading'} data-phase={phase}>
    {phase === 'add' ? <FrameMark/> : <FrameMark percent={100 * completed / total}/>}
    {phase !== 'add' && <div className="loading-brand"><strong>PhotoFrame</strong> Web</div>}
    <div className="loading-status" role="progressbar" aria-label={label} aria-valuenow={completed}
      aria-valuemax={total} aria-valuetext={`${total}장 중 ${completed}장`}>
      {label}<span>{completed} / {total}</span>
    </div>
  </div>;
}
