import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const Icon = {
  home: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>
  ),
  history: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></svg>
  ),
  weight: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19 10 12l4 3 6-8" /><path d="M15 7h5v5" /></svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5 10 17.5 19 7" /></svg>
  ),
  back: (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
  ),
  chevron: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
  ),
};

function parseNum(s: string): number | undefined {
  const t = s.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();
  if (t === '') return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/** − 値 + のステッパー。中央は直接入力も可能 */
export function Stepper(props: {
  value?: number;
  step: number;
  min?: number;
  decimal?: boolean;
  label?: string;
  onChange: (v: number | undefined) => void;
}) {
  const { value, step, min = 0, decimal, onChange } = props;
  const [text, setText] = useState(value === undefined ? '' : String(value));
  useEffect(() => {
    setText(value === undefined ? '' : String(value));
  }, [value]);
  const bump = (d: number) => {
    const v = Math.max(min, Math.round(((value ?? 0) + d) * 100) / 100);
    onChange(v);
  };
  return (
    <div>
      <div className="stepper">
        <button type="button" aria-label="減らす" onClick={() => bump(-step)}>−</button>
        <input
          className="num"
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={text}
          placeholder="—"
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={() => {
            const n = parseNum(text);
            if (n !== value) onChange(n === undefined ? undefined : Math.max(min, n));
            else setText(value === undefined ? '' : String(value));
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <button type="button" aria-label="増やす" onClick={() => bump(step)}>+</button>
      </div>
      {props.label && <div className="stepper-label">{props.label}</div>}
    </div>
  );
}

export function Sheet(props: { title?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return createPortal(
    <div className="overlay" onClick={props.onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="sheet-grip" />
        {props.title && <h2>{props.title}</h2>}
        {props.children}
      </div>
    </div>,
    document.body,
  );
}

export function TopBar(props: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <div className="topbar">
      <div className="side">
        {props.onBack && (
          <button className="btn ghost" onClick={props.onBack} aria-label="戻る">
            {Icon.back}
          </button>
        )}
      </div>
      <h1>{props.title}</h1>
      <div className="side right">{props.right}</div>
    </div>
  );
}

export function NumField(props: { label: string; value?: number; onChange: (v: number | undefined) => void; placeholder?: string; suffix?: string }) {
  const [text, setText] = useState(props.value === undefined ? '' : String(props.value));
  useEffect(() => {
    setText(props.value === undefined ? '' : String(props.value));
  }, [props.value]);
  return (
    <label className="field">
      <span>
        {props.label}
        {props.suffix && <span className="dim">（{props.suffix}）</span>}
      </span>
      <input
        className="num"
        inputMode="decimal"
        value={text}
        placeholder={props.placeholder ?? '未設定'}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => props.onChange(parseNum(text))}
      />
    </label>
  );
}

let toastSetter: ((s: string | null) => void) | null = null;
export function toast(msg: string) {
  toastSetter?.(msg);
}
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    toastSetter = setMsg;
    return () => {
      toastSetter = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2200);
    return () => clearTimeout(t);
  }, [msg]);
  return msg ? <div className="toast">{msg}</div> : null;
}
