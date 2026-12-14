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
  /** 所属ジム（店舗別設置マシン） */
  gymId?: string;
  /** 重量単位。未設定は kg */
  unit?: WeightUnit;
  /** 重量刻み（マシンの単位）。未確認なら undefined */
  increment?: number;
  /** 選択可能重量の一覧（判明している場合） */
  weightOptions?: number[];
  minWeight?: number;
  maxWeight?: number;
  seatNotes?: string;
  notes?: string;
  /** 参考画像（端末内のみ。縮小したJPEGのdata URL） */
  image?: string;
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
  gymId?: string;
  /** 取り込みデータの識別子（重複登録防止） */
  importId?: string;
  /** 開始時刻が不明（日付のみ判明） */
  timeUnknown?: boolean;
  /** 体調 1(悪い)〜5(良い) */
  condition?: number;
  /** 利用可能時間(分) */
  availableMinutes?: number;
  /** 終了時の疲労感 1(余裕)〜4(限界) */
  fatigue?: number;
  notes?: string;
}

/** セッション内の種目（マシン）1件 */
export interface Entry {
  id: string;
  sessionId: string;
  machineId: string;
  order: number;
  note?: string;
  /** 予定していたマシン。途中追加の種目は undefined */
  plannedMachineId?: string;
  /** 予定していたが未登録のマシン名（取り込み時など） */
  plannedName?: string;
  /** 変更理由 */
  changeReason?: string;
  /** 手動で設定した状態。未設定ならセットの完了状況から判定 */
  status?: 'skipped' | 'aborted';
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
  /** 余力（あと何回できたか）。未入力は undefined。6 = 6〜9回、10 = 10回以上 */
  rir?: number;
  done: boolean;
  doneAt?: number;
  /** 一度でも完了にしたセット。未完了に戻しても一括変更の対象にしない */
  wasDone?: boolean;
  /** 重量の単位（マシンの単位を記録時に保存） */
  unit?: WeightUnit;
  /** ウォーミングアップセット */
  warmup?: boolean;
  note?: string;
  /** 有酸素運動の時間(分)・距離(km) */
  minutes?: number;
  distanceKm?: number;
  /** 有酸素運動の速度(km/h)・傾斜(%) */
  speedKmh?: number;
  incline?: number;
}

export interface BodyWeight {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  weight: number;
  note?: string;
  /** 測定場所 */
  place?: string;
  /** 測定時刻 HH:MM */
  time?: string;
  /** トレーニング前後 */
  timing?: 'before' | 'after' | 'other';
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

export type WeightUnit = 'kg' | 'lb';

export interface Gym {
  id: string;
  name: string;
  /** 施設名が未確認 */
  unconfirmed?: boolean;
  notes?: string;
  createdAt: number;
}

export interface KV {
  key: string;
  value: unknown;
}

export class GymDB extends Dexie {
  exercises!: EntityTable<Exercise, 'id'>;
  gyms!: EntityTable<Gym, 'id'>;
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
    this.version(2)
      .stores({
        gyms: 'id',
        machines: 'id, exerciseId, active, gymId',
        sessions: 'id, startedAt, status, gymId, importId',
      })
      .upgrade(async (tx) => {
        // 既存データ（初回トレーニング = FIT365）を既定ジムに紐付ける
        const machines = await tx.table('machines').count();
        const sessions = await tx.table('sessions').count();
        if (machines === 0 && sessions === 0) return;
        const profile = ((await tx.table('kv').get('profile'))?.value ?? {}) as Profile;
        const gymId = uid();
        await tx.table('gyms').add({ id: gymId, name: profile.store || 'FIT365（店舗未確定）', unconfirmed: !profile.store, createdAt: Date.now() });
        await tx.table('machines').toCollection().modify((m: Machine) => {
          m.gymId ??= gymId;
          m.unit ??= 'kg';
        });
        await tx.table('sessions').toCollection().modify((s: Session) => {
          s.gymId ??= gymId;
        });
      });
  }
}

export const db = new GymDB();

export const TABLES = ['exercises', 'gyms', 'machines', 'sessions', 'entries', 'sets', 'bodyWeights', 'kv'] as const;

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

export const unitOf = (m?: { unit?: WeightUnit }): WeightUnit => m?.unit ?? 'kg';
export const LB = 0.45359237;
export const toKg = (w: number, unit?: WeightUnit) => (unit === 'lb' ? w * LB : w);
