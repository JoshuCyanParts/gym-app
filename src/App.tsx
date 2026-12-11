import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { db, getKV } from './db';
import { BUILTIN_EXERCISES } from './seed';
import { Icon, ToastHost } from './components/ui';
import { RestBar } from './components/RestBar';
import { Home } from './screens/Home';
import { History } from './screens/History';
import { Weight } from './screens/Weight';
import { Settings } from './screens/Settings';
import { Onboarding } from './screens/Onboarding';
import { SessionScreen } from './screens/Session';
import { Machines } from './screens/Machines';
import { ImportScreen } from './screens/Import';

export type Tab = 'home' | 'history' | 'weight' | 'settings';
export type View = { kind: 'tab' } | { kind: 'session'; id: string } | { kind: 'machines' } | { kind: 'import' };

export interface Nav {
  openSession: (id: string) => void;
  openMachines: () => void;
  openImport: () => void;
  back: () => void;
  setTab: (t: Tab) => void;
}

async function ensureSeed() {
  // 組み込み種目マスターを最新に保つ（ユーザー追加分は触らない）
  await db.exercises.bulkPut(BUILTIN_EXERCISES);
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* noop */
  }
}

export function App() {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [view, setView] = useState<View>({ kind: 'tab' });
  const onboarded = useLiveQuery(() => getKV<boolean>('onboarded', false), [], undefined);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    ensureSeed().then(() => setReady(true));
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, view]);

  useEffect(() => {
    // 初回設定前（記録中のデータがない）なら新しいバージョンをすぐ適用
    if (needRefresh && onboarded === false) void updateServiceWorker(true);
  }, [needRefresh, onboarded, updateServiceWorker]);

  if (!ready || onboarded === undefined) return null;
  if (!onboarded) return <Onboarding />;

  const nav: Nav = {
    openSession: (id) => setView({ kind: 'session', id }),
    openMachines: () => setView({ kind: 'machines' }),
    openImport: () => setView({ kind: 'import' }),
    back: () => setView({ kind: 'tab' }),
    setTab: (t) => {
      setTab(t);
      setView({ kind: 'tab' });
    },
  };

  return (
    <div className="app">
      {needRefresh && (
        <div className="toast" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          新しいバージョンがあります
          <button className="btn sm primary" onClick={() => updateServiceWorker(true)}>
            更新
          </button>
        </div>
      )}
      <ToastHost />
      {view.kind === 'session' && <SessionScreen id={view.id} nav={nav} />}
      {view.kind === 'machines' && <Machines nav={nav} />}
      {view.kind === 'import' && <ImportScreen nav={nav} />}
      {view.kind === 'tab' && (
        <>
          {tab === 'home' && <Home nav={nav} />}
          {tab === 'history' && <History nav={nav} />}
          {tab === 'weight' && <Weight />}
          {tab === 'settings' && <Settings nav={nav} />}
          <nav className="tabbar">
            {(
              [
                ['home', 'ホーム', Icon.home],
                ['history', '履歴', Icon.history],
                ['weight', '体重', Icon.weight],
                ['settings', '設定', Icon.settings],
              ] as const
            ).map(([t, label, icon]) => (
              <button key={t} className={tab === t ? 'on' : ''} onClick={() => nav.setTab(t)}>
                {icon}
                {label}
              </button>
            ))}
          </nav>
        </>
      )}
      <RestBar withTabs={view.kind === 'tab'} />
    </div>
  );
}
