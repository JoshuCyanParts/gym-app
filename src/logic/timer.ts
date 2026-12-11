import { useSyncExternalStore } from 'react';

/**
 * インターバルタイマー。
 * iPhoneのPWAは画面消灯中に処理が止まるため、終了時刻(endAt)で管理し、
 * 復帰時に正しい残り時間を表示する。動作中は画面消灯を防ぐ（Wake Lock）。
 */
interface TimerState {
  endAt: number | null;
  total: number;
}

const KEY = 'rest-timer';
let state: TimerState = load();
const listeners = new Set<() => void>();
let wakeLock: WakeLockSentinel | null = null;
let audio: AudioContext | null = null;
let ticker: number | undefined;
let soundOn = true;

function load(): TimerState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (s && typeof s.endAt === 'number' && s.endAt > Date.now()) return s;
  } catch {
    /* noop */
  }
  return { endAt: null, total: 0 };
}

function emit() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function setTimerSound(on: boolean) {
  soundOn = on;
}

/** ユーザー操作の中で呼ぶ（iOSは操作起点でないと音が鳴らせない） */
function unlockAudio() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
  } catch {
    /* noop */
  }
}

function beep() {
  if (!soundOn || !audio) return;
  const t0 = audio.currentTime;
  [0, 0.25, 0.5].forEach((dt, i) => {
    const o = audio!.createOscillator();
    const g = audio!.createGain();
    o.frequency.value = i === 2 ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(0.4, t0 + dt + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.2);
    o.connect(g).connect(audio!.destination);
    o.start(t0 + dt);
    o.stop(t0 + dt + 0.22);
  });
}

async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch {
    /* 非対応・拒否 */
  }
}

function releaseWakeLock() {
  void wakeLock?.release();
  wakeLock = null;
}

function startTicker() {
  window.clearInterval(ticker);
  ticker = window.setInterval(() => {
    if (state.endAt && Date.now() >= state.endAt) {
      beep();
      stopRest();
    } else listeners.forEach((l) => l());
  }, 250);
}

export function startRest(seconds: number) {
  unlockAudio();
  state = { endAt: Date.now() + seconds * 1000, total: seconds };
  void acquireWakeLock();
  startTicker();
  emit();
}

export function addRest(seconds: number) {
  if (!state.endAt) return;
  state = { endAt: Math.max(Date.now() + 1000, state.endAt + seconds * 1000), total: Math.max(1, state.total + seconds) };
  emit();
}

export function stopRest() {
  window.clearInterval(ticker);
  state = { endAt: null, total: 0 };
  releaseWakeLock();
  emit();
}

if (state.endAt) startTicker();

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.endAt) {
    if (Date.now() >= state.endAt) stopRest();
    else void acquireWakeLock();
  }
});

let snapshot = { ...state, now: Date.now() };
function getSnapshot() {
  const now = Math.floor(Date.now() / 250);
  if (snapshot.endAt !== state.endAt || snapshot.total !== state.total || Math.floor(snapshot.now / 250) !== now) {
    snapshot = { ...state, now: Date.now() };
  }
  return snapshot;
}

export function useRestTimer() {
  const s = useSyncExternalStore(subscribe, getSnapshot);
  const remaining = s.endAt ? Math.max(0, (s.endAt - s.now) / 1000) : 0;
  return { running: s.endAt !== null, remaining, total: s.total };
}
