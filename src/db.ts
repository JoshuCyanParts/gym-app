import Dexie, { type EntityTable } from 'dexie';

/** 部位 */
export type BodyPart = 'chest' | 'back' | 'shoulders' | 'arms' | 'core' | 'legs' | 'glutes' | 'cardio';

export const BODY_PART_LABEL: Record<BodyPart, string> = {
  chest: '胸',
  back: '背中',
  shoulders: '肩',
  arms: '腕',
  core: '体幹',
  legs: '脚',
  glutes: '臀部',
  cardio: '有酸素',
};

/** 基本種目（マスター）。個別マシンとは分離して管理する */
export interface Exercise {
  id: string;
  name: string;
  aliases: string[];
  bodyPart: BodyPart;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  kind: 'strength' | 'cardio';
  builtin: boolean;
}

/** 個別マシン。重量実績はマシン単位で管理する */
export interface Machine {
  id: string;
  exerciseId: string;
  name: string;
  maker?: string;
  series?: string;
  model?: string;
  store?: string;
  /** 重量刻み(kg)。未確認なら undefined */
  increment?: number;
  minWeight?: number;
  maxWeight?: number;
  seatNotes?: string;
  notes?: string;
  active: boolean;
  createdAt: number;
}

export type SessionStatus = 'active' | 'done';

/** トレーニング1回分 */
export interface Session {
  id: string;
  startedAt: number;
  endedAt?: number;
  status: SessionStatus;
  store?: string;
  /** 体調 1(悪い)〜5(良い) */
  condition?: number;
  /** 利用可能時間(分) */
  availableMinutes?: number;
  notes?: string;
}

/** セッション内の種目（マシン）1件 */
export interface Entry {
  id: string;
  sessionId: string;
  machineId: string;
  order: number;
  note?: string;
}

/** セット単位の実績。planned* は予定、weight/reps/rir は実績 */
export interface SetRecord {
  id: string;
  entryId: string;
  sessionId: string;
  machineId: string;
  index: number;
  plannedWeight?: number;
  plannedReps?: number;
  weight?: number;
  reps?: number;
  /** あと何回できたか。未入力は undefined */
  rir?: number;
  done: boolean;
  doneAt?: number;
}

export interface BodyWeight {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  weight: number;
  note?: string;
  createdAt: number;
}

export interface Profile {
  heightCm?: number;
  age?: number;
  initialWeight?: number;
  initialDate?: string;
  goalWeight?: number;
  store?: string;
}

export interface Prefs {
  repMin: number;
  repMax: number;
  defaultSets: number;
  restSeconds: number;
  /** 刻み未設定マシンで使う目安の刻み */
  fallbackIncrement: number;
  sound: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  repMin: 8,
  repMax: 12,
  defaultSets: 3,
  restSeconds: 90,
  fallbackIncrement: 2.5,
  sound: true,
};

export interface KV {
  key: string;
  value: unknown;
}

export class GymDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  machines!: EntityTable<Machine, 'id'>;
  sessions!: EntityTable<Session, 'id'>;
  entries!: EntityTable<Entry, 'id'>;
  sets!: EntityTable<SetRecord, 'id'>;
  bodyWeights!: EntityTable<BodyWeight, 'id'>;
  kv!: EntityTable<KV, 'key'>;

  constructor(name = 'gym-app') {
    super(name);
    this.version(1).stores({
      exercises: 'id, bodyPart',
      machines: 'id, exerciseId, active',
      sessions: 'id, startedAt, status',
      entries: 'id, sessionId, machineId',
      sets: 'id, entryId, sessionId, machineId',
      bodyWeights: 'id, date',
      kv: 'key',
    });
  }
}

export const db = new GymDB();

export const TABLES = ['exercises', 'machines', 'sessions', 'entries', 'sets', 'bodyWeights', 'kv'] as const;

export function uid(): string {
  return crypto.randomUUID();
}

export async function getKV<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setKV(key: string, value: unknown) {
  await db.kv.put({ key, value });
}
