export interface DailyRecord {
  date: string; // YYYY-MM-DD
  hrv: number | null; // ms
  rhr: number | null; // bpm
  recovery: number | null; // 0-100 %
  strain: number | null; // 0-21
  sleepHours: number | null; // main sleep actual hours
  deepHours: number | null; // SWS hours
  remHours: number | null; // REM hours
  lightHours: number | null; // Light sleep hours
  sleepEfficiency: number | null; // %
  sleepPerformance: number | null; // %
  respiratoryRate: number | null; // rpm
  skinTemp: number | null; // celsius
  spo2: number | null; // %
  calories: number | null; // kcal
}

export interface WorkoutRecord {
  date: string; // YYYY-MM-DD
  sport: string;
  strain: number;
  durationMin: number;
  calories: number;
  avgHr: number | null;
  maxHr: number | null;
}

export interface JournalEntry {
  date: string; // YYYY-MM-DD
  question: string;
  answeredYes: boolean;
}

export interface WhoopDataset {
  labName: string;
  labEmoji: string;
  timezone: string;
  dataSource: 'demo' | 'csv' | 'whoop_api';
  updatedAt: string;
  daily: DailyRecord[];
  workouts: WorkoutRecord[];
  journal: JournalEntry[];
}

export interface MonthlySummary {
  month: string; // YYYY-MM
  label: string; // YYYY-MM or YYYY-MM*
  totalDays: number;
  recoveryDays: number;
  avgHrv: number | null;
  avgRhr: number | null;
  avgRecovery: number | null;
  greenPct: number;
  yellowPct: number;
  redPct: number;
  avgSleepHours: number | null;
  avgDeepHours: number | null;
  avgRemHours: number | null;
  avgLightHours: number | null;
  avgStrain: number | null;
  workoutCount: number;
  isPartial: boolean;
  isSparse: boolean;
  // Month-over-Month deltas
  momHrv: number | null;
  momRhr: number | null;
  momRecovery: number | null;
  momSleepHours: number | null;
  momStrain: number | null;
  momWorkouts: number | null;
}

export interface PkSnapshotDoc {
  id?: string;
  ownerId: string;
  displayName: string;
  emoji: string;
  periodLabel: string;
  isPublic: boolean;
  avgHrv: number;
  avgRhr: number;
  avgRecovery: number;
  avgSleepHours: number;
  avgDeepHours: number;
  avgRemHours: number;
  avgStrain: number;
  workoutsPerMonth: number;
  greenPct: number;
  createdAt: string;
}

export interface WhoopConnectionDoc {
  ownerId: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  autoSyncEnabled: boolean;
  syncIntervalHours: number;
  lastSyncAt: string;
  updatedAt: string;
}

export type LabTab = 'daily' | 'history' | 'deepdive' | 'pk';
