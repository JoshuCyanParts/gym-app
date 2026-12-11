import { fmtKg } from '../format';

/** 軽量な折れ線グラフ（SVG）。goal を渡すと目標ラインを表示 */
export function LineChart(props: { points: { t: number; v: number }[]; height?: number; goal?: number; unit?: string }) {
  const { points, goal } = props;
  const W = 340;
  const H = props.height ?? 160;
  const pad = { l: 34, r: 10, t: 12, b: 20 };
  if (points.length === 0) return null;
  const vs = points.map((p) => p.v).concat(goal !== undefined ? [goal] : []);
  let min = Math.min(...vs);
  let max = Math.max(...vs);
  if (max - min < 1) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  min -= span * 0.1;
  max += span * 0.1;
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const x = (t: number) => pad.l + (t1 === t0 ? (W - pad.l - pad.r) / 2 : ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${d} L${x(t1).toFixed(1)},${H - pad.b} L${x(t0).toFixed(1)},${H - pad.b} Z`;
  const ticks = [max - span * 0.1, (max + min) / 2, min + span * 0.1];
  const md = (t: number) => {
    const dt = new Date(t);
    return `${dt.getMonth() + 1}/${dt.getDate()}`;
  };
  const last = points[points.length - 1];

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="推移グラフ">
      <defs>
        <linearGradient id="lc-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" />
          <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--dim)">{fmtKg(Math.round(v * 10) / 10)}</text>
        </g>
      ))}
      {goal !== undefined && (
        <g>
          <line x1={pad.l} x2={W - pad.r} y1={y(goal)} y2={y(goal)} stroke="var(--keep)" strokeDasharray="4 4" strokeWidth="1.5" />
          <text x={W - pad.r} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="var(--keep)">目標 {fmtKg(goal)}</text>
        </g>
      )}
      <path d={area} fill="url(#lc-fill)" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p) => (
        <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r={points.length > 30 ? 0 : 3} fill="var(--accent)" />
      ))}
      <circle cx={x(last.t)} cy={y(last.v)} r="5" fill="var(--bg)" stroke="var(--accent)" strokeWidth="2.5" />
      <text x={pad.l} y={H - 4} fontSize="10" fill="var(--dim)">{md(t0)}</text>
      {t1 !== t0 && <text x={W - pad.r} y={H - 4} textAnchor="end" fontSize="10" fill="var(--dim)">{md(t1)}</text>}
    </svg>
  );
}
