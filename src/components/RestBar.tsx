import { addRest, stopRest, useRestTimer } from '../logic/timer';
import { fmtSec } from '../format';

export function RestBar({ withTabs }: { withTabs: boolean }) {
  const { running, remaining, total } = useRestTimer();
  if (!running) return null;
  return (
    <div className={`rest ${withTabs ? 'with-tabs' : 'above-actions'}`} role="timer">
      <div className="grow">
        <div className="tiny bold" style={{ opacity: 0.7 }}>インターバル</div>
        <div className="t num">{fmtSec(remaining)}</div>
      </div>
      <button onClick={() => addRest(-15)}>−15</button>
      <button onClick={() => addRest(30)}>+30</button>
      <button onClick={stopRest}>終了</button>
      <div className="bar" style={{ width: `${total ? (remaining / total) * 100 : 0}%` }} />
    </div>
  );
}
