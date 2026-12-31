import JSZip from 'jszip';
import Papa from 'papaparse';
import type { DailyRecord, JournalEntry, WhoopDataset, WorkoutRecord } from '../types/whoop';

type CsvRow = Record<string, string | undefined>;

function toNumber(val: string | undefined): number | null {
  if (val === undefined || val === null) return null;
  const cleaned = String(val).trim().replace(/%/g, '');
  if (!cleaned || cleaned === '--' || cleaned.toLowerCase() === 'nan') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function pickField(row: CsvRow, candidates: string[]): string | undefined {
  for (const key of candidates) {
    if (row[key] !== undefined && row[key] !== '') return row[key];
  }
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(row)) {
    if (v !== undefined && v !== '') lowerMap.set(k.trim().toLowerCase(), v);
  }
  for (const key of candidates) {
    const found = lowerMap.get(key.toLowerCase());
    if (found !== undefined) return found;
  }
  return undefined;
}

function extractDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function parseCsvText(text: string): CsvRow[] {
  const res = Papa.parse<CsvRow>(text, {
    header: true,
    skipEmptyLines: true,
  });
  return res.data || [];
}

function minToHours(min: number | null): number | null {
  if (min === null) return null;
  return Math.round((min / 60) * 100) / 100;
}

export interface ParsedWhoopImport {
  daily: DailyRecord[];
  workouts: WorkoutRecord[];
  journal: JournalEntry[];
  matchedFiles: string[];
}

export async function parseWhoopFiles(files: FileList | File[]): Promise<ParsedWhoopImport> {
  const csvEntries: { name: string; content: string }[] = [];

  for (const file of Array.from(files)) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      const zip = await JSZip.loadAsync(file);
      for (const [entryName, zipObj] of Object.entries(zip.files)) {
        if (!zipObj.dir && entryName.toLowerCase().endsWith('.csv') && !entryName.includes('__MACOSX')) {
          const content = await zipObj.async('text');
          csvEntries.push({ name: entryName.split('/').pop() || entryName, content });
        }
      }
    } else if (lower.endsWith('.csv')) {
      const content = await file.text();
      csvEntries.push({ name: file.name, content });
    }
  }

  const dailyMap = new Map<string, DailyRecord>();
  const workouts: WorkoutRecord[] = [];
  const journal: JournalEntry[] = [];
  const matchedFiles: string[] = [];

  const getOrCreateDaily = (date: string): DailyRecord => {
    let rec = dailyMap.get(date);
    if (!rec) {
      rec = {
        date,
        hrv: null,
        rhr: null,
        recovery: null,
        strain: null,
        sleepHours: null,
        deepHours: null,
        remHours: null,
        lightHours: null,
        sleepEfficiency: null,
        sleepPerformance: null,
        respiratoryRate: null,
        skinTemp: null,
        spo2: null,
        calories: null,
      };
      dailyMap.set(date, rec);
    }
    return rec;
  };

  for (const { name, content } of csvEntries) {
    const lowerName = name.toLowerCase();
    const rows = parseCsvText(content);
    if (rows.length === 0) continue;
    const headers = Object.keys(rows[0]).map((h) => h.toLowerCase());

    const isCycles =
      lowerName.includes('physiological_cycle') ||
      (headers.some((h) => h.includes('recovery score')) && headers.some((h) => h.includes('day strain')));
    const isSleeps =
      lowerName.includes('sleep') && !isCycles && headers.some((h) => h.includes('asleep duration') || h.includes('deep (sws)'));
    const isWorkouts =
      lowerName.includes('workout') || headers.some((h) => h.includes('activity name') || h.includes('activity strain'));
    const isJournal =
      lowerName.includes('journal') || headers.some((h) => h.includes('question text'));

    if (isCycles) {
      matchedFiles.push(name);
      for (const row of rows) {
        const date = extractDate(
          pickField(row, ['Cycle start time', 'Cycle Start Time', 'Date', 'date'])
        );
        if (!date) continue;
        const rec = getOrCreateDaily(date);
        const hrv = toNumber(pickField(row, ['Heart rate variability (ms)', 'HRV (ms)', 'HRV']));
        const rhr = toNumber(pickField(row, ['Resting heart rate (bpm)', 'RHR (bpm)', 'RHR']));
        const recovery = toNumber(pickField(row, ['Recovery score %', 'Recovery Score %', 'Recovery']));
        const strain = toNumber(pickField(row, ['Day Strain', 'Strain']));
        const asleepMin = toNumber(pickField(row, ['Asleep duration (min)', 'Sleep Duration (min)']));
        const deepMin = toNumber(pickField(row, ['Deep (SWS) duration (min)', 'Deep Sleep (min)']));
        const remMin = toNumber(pickField(row, ['REM duration (min)', 'REM Sleep (min)']));
        const lightMin = toNumber(pickField(row, ['Light sleep duration (min)', 'Light Sleep (min)']));
        const eff = toNumber(pickField(row, ['Sleep efficiency %']));
        const perf = toNumber(pickField(row, ['Sleep performance %']));
        const resp = toNumber(pickField(row, ['Respiratory rate (rpm)']));
        const temp = toNumber(pickField(row, ['Skin temp (celsius)']));
        const spo2 = toNumber(pickField(row, ['Blood oxygen %']));
        const cals = toNumber(pickField(row, ['Energy burned (cal)']));

        if (hrv !== null) rec.hrv = Math.round(hrv * 10) / 10;
        if (rhr !== null) rec.rhr = Math.round(rhr * 10) / 10;
        if (recovery !== null) rec.recovery = Math.round(recovery);
        if (strain !== null) rec.strain = Math.round(strain * 10) / 10;
        if (asleepMin !== null && rec.sleepHours === null) rec.sleepHours = minToHours(asleepMin);
        if (deepMin !== null && rec.deepHours === null) rec.deepHours = minToHours(deepMin);
        if (remMin !== null && rec.remHours === null) rec.remHours = minToHours(remMin);
        if (lightMin !== null && rec.lightHours === null) rec.lightHours = minToHours(lightMin);
        if (eff !== null) rec.sleepEfficiency = Math.round(eff);
        if (perf !== null) rec.sleepPerformance = Math.round(perf);
        if (resp !== null) rec.respiratoryRate = Math.round(resp * 10) / 10;
        if (temp !== null) rec.skinTemp = Math.round(temp * 10) / 10;
        if (spo2 !== null) rec.spo2 = Math.round(spo2 * 10) / 10;
        if (cals !== null) rec.calories = Math.round(cals);
      }
    } else if (isSleeps) {
      matchedFiles.push(name);
      for (const row of rows) {
        const napRaw = (pickField(row, ['Nap', 'nap']) || '').toLowerCase();
        if (napRaw === 'true' || napRaw === '1' || napRaw === 'yes') continue; // Main sleep only
        const date = extractDate(
          pickField(row, ['Cycle start time', 'Sleep onset', 'Wake onset'])
        );
        if (!date) continue;
        const rec = getOrCreateDaily(date);
        const asleepMin = toNumber(pickField(row, ['Asleep duration (min)']));
        const deepMin = toNumber(pickField(row, ['Deep (SWS) duration (min)']));
        const remMin = toNumber(pickField(row, ['REM duration (min)']));
        const lightMin = toNumber(pickField(row, ['Light sleep duration (min)']));
        const eff = toNumber(pickField(row, ['Sleep efficiency %']));
        const perf = toNumber(pickField(row, ['Sleep performance %']));

        if (asleepMin !== null) rec.sleepHours = minToHours(asleepMin);
        if (deepMin !== null) rec.deepHours = minToHours(deepMin);
        if (remMin !== null) rec.remHours = minToHours(remMin);
        if (lightMin !== null) rec.lightHours = minToHours(lightMin);
        if (eff !== null) rec.sleepEfficiency = Math.round(eff);
        if (perf !== null) rec.sleepPerformance = Math.round(perf);
      }
    } else if (isWorkouts) {
      matchedFiles.push(name);
      for (const row of rows) {
        const date = extractDate(
          pickField(row, ['Workout start time', 'Cycle start time', 'Date'])
        );
        if (!date) continue;
        const sport = (pickField(row, ['Activity name', 'Sport', 'Activity']) || '训练').trim();
        const strain = toNumber(pickField(row, ['Activity Strain', 'Strain'])) ?? 0;
        const durationMin = toNumber(pickField(row, ['Duration (min)', 'Duration'])) ?? 0;
        const calories = toNumber(pickField(row, ['Energy burned (cal)', 'Calories'])) ?? 0;
        const avgHr = toNumber(pickField(row, ['Average HR (bpm)']));
        const maxHr = toNumber(pickField(row, ['Max HR (bpm)']));
        workouts.push({
          date,
          sport,
          strain: Math.round(strain * 10) / 10,
          durationMin: Math.round(durationMin),
          calories: Math.round(calories),
          avgHr: avgHr !== null ? Math.round(avgHr) : null,
          maxHr: maxHr !== null ? Math.round(maxHr) : null,
        });
      }
    } else if (isJournal) {
      matchedFiles.push(name);
      for (const row of rows) {
        const date = extractDate(pickField(row, ['Cycle start time', 'Date']));
        const question = (pickField(row, ['Question text', 'Question']) || '').trim();
        const ansRaw = (pickField(row, ['Answered yes', 'Answer']) || '').trim().toLowerCase();
        if (!date || !question) continue;
        const answeredYes = ansRaw === 'true' || ansRaw === 'yes' || ansRaw === '1';
        journal.push({ date, question, answeredYes });
      }
    }
  }

  const daily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  workouts.sort((a, b) => a.date.localeCompare(b.date));
  journal.sort((a, b) => a.date.localeCompare(b.date));

  return { daily, workouts, journal, matchedFiles };
}

// Normalize live WHOOP Developer v2/v1 API response
export function normalizeWhoopApiResponse(payload: {
  cycles?: Array<{
    id?: number | string;
    start?: string;
    score?: { strain?: number; kilojoule?: number };
  }>;
  recoveries?: Array<{
    cycle_id?: number | string;
    created_at?: string;
    score?: {
      recovery_score?: number;
      resting_heart_rate?: number;
      hrv_rmssd_milli?: number;
      spo2_percentage?: number;
      skin_temp_celsius?: number;
    };
  }>;
  sleeps?: Array<{
    start?: string;
    nap?: boolean;
    score?: {
      sleep_efficiency_percentage?: number;
      sleep_performance_percentage?: number;
      respiratory_rate?: number;
      stage_summary?: {
        total_slow_wave_sleep_time_milli?: number;
        total_rem_sleep_time_milli?: number;
        total_light_sleep_time_milli?: number;
      };
    };
  }>;
  workouts?: Array<{
    start?: string;
    end?: string;
    sport_id?: number;
    sport_name?: string;
    score?: {
      strain?: number;
      average_heart_rate?: number;
      max_heart_rate?: number;
      kilojoule?: number;
    };
  }>;
}): { daily: DailyRecord[]; workouts: WorkoutRecord[] } {
  const map = new Map<string, DailyRecord>();
  const cycleIdToDate = new Map<string, string>();

  const get = (date: string): DailyRecord => {
    let r = map.get(date);
    if (!r) {
      r = {
        date,
        hrv: null,
        rhr: null,
        recovery: null,
        strain: null,
        sleepHours: null,
        deepHours: null,
        remHours: null,
        lightHours: null,
        sleepEfficiency: null,
        sleepPerformance: null,
        respiratoryRate: null,
        skinTemp: null,
        spo2: null,
        calories: null,
      };
      map.set(date, r);
    }
    return r;
  };

  for (const c of payload.cycles || []) {
    const d = extractDate(c.start);
    if (!d) continue;
    if (c.id !== undefined && c.id !== null) {
      cycleIdToDate.set(String(c.id), d);
    }
    const rec = get(d);
    if (c.score?.strain !== undefined) rec.strain = Math.round(c.score.strain * 10) / 10;
    if (c.score?.kilojoule !== undefined) rec.calories = Math.round(c.score.kilojoule * 0.239);
  }

  for (const r of payload.recoveries || []) {
    const d =
      (r.cycle_id != null && cycleIdToDate.get(String(r.cycle_id))) ||
      extractDate(r.created_at);
    if (!d || !r.score) continue;
    const rec = get(d);
    if (r.score.recovery_score !== undefined) rec.recovery = Math.round(r.score.recovery_score);
    if (r.score.resting_heart_rate !== undefined) rec.rhr = Math.round(r.score.resting_heart_rate * 10) / 10;
    if (r.score.hrv_rmssd_milli !== undefined) rec.hrv = Math.round(r.score.hrv_rmssd_milli * 10) / 10;
    if (r.score.spo2_percentage !== undefined) rec.spo2 = Math.round(r.score.spo2_percentage * 10) / 10;
    if (r.score.skin_temp_celsius !== undefined) rec.skinTemp = Math.round(r.score.skin_temp_celsius * 10) / 10;
  }

  for (const s of payload.sleeps || []) {
    if (s.nap) continue;
    const d = extractDate(s.start);
    if (!d || !s.score) continue;
    const rec = get(d);
    const st = s.score.stage_summary;
    if (st) {
      const deep = (st.total_slow_wave_sleep_time_milli || 0) / 3600000;
      const rem = (st.total_rem_sleep_time_milli || 0) / 3600000;
      const light = (st.total_light_sleep_time_milli || 0) / 3600000;
      rec.deepHours = Math.round(deep * 100) / 100;
      rec.remHours = Math.round(rem * 100) / 100;
      rec.lightHours = Math.round(light * 100) / 100;
      rec.sleepHours = Math.round((deep + rem + light) * 100) / 100;
    }
    if (s.score.sleep_efficiency_percentage !== undefined)
      rec.sleepEfficiency = Math.round(s.score.sleep_efficiency_percentage);
    if (s.score.sleep_performance_percentage !== undefined)
      rec.sleepPerformance = Math.round(s.score.sleep_performance_percentage);
    if (s.score.respiratory_rate !== undefined)
      rec.respiratoryRate = Math.round(s.score.respiratory_rate * 10) / 10;
  }

  const workouts: WorkoutRecord[] = (payload.workouts || [])
    .map((w) => {
      const d = extractDate(w.start);
      if (!d) return null;
      const durMin =
        w.start && w.end
          ? Math.max(1, Math.round((new Date(w.end).getTime() - new Date(w.start).getTime()) / 60000))
          : 45;
      return {
        date: d,
        sport: w.sport_name || (w.sport_id !== undefined ? `运动 #${w.sport_id}` : '训练'),
        strain: Math.round((w.score?.strain || 0) * 10) / 10,
        durationMin: durMin,
        calories: Math.round((w.score?.kilojoule || 0) * 0.239),
        avgHr: w.score?.average_heart_rate ? Math.round(w.score.average_heart_rate) : null,
        maxHr: w.score?.max_heart_rate ? Math.round(w.score.max_heart_rate) : null,
      };
    })
    .filter((x): x is WorkoutRecord => x !== null);

  return {
    daily: Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date)),
    workouts: workouts.sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function mergeWhoopDatasets(
  existing: WhoopDataset,
  incoming: { daily: DailyRecord[]; workouts: WorkoutRecord[] }
): WhoopDataset {
  const nowIso = new Date().toISOString();
  if (existing.dataSource === 'demo') {
    return {
      ...existing,
      dataSource: 'whoop_api',
      updatedAt: nowIso,
      daily: [...incoming.daily].sort((a, b) => a.date.localeCompare(b.date)),
      workouts: [...incoming.workouts].sort((a, b) => a.date.localeCompare(b.date)),
      journal: [],
    };
  }

  const dailyMap = new Map<string, DailyRecord>();
  for (const d of existing.daily) {
    dailyMap.set(d.date, { ...d });
  }
  for (const inc of incoming.daily) {
    const prev = dailyMap.get(inc.date);
    if (!prev) {
      dailyMap.set(inc.date, { ...inc });
    } else {
      dailyMap.set(inc.date, {
        date: inc.date,
        hrv: inc.hrv ?? prev.hrv,
        rhr: inc.rhr ?? prev.rhr,
        recovery: inc.recovery ?? prev.recovery,
        strain: inc.strain ?? prev.strain,
        sleepHours: inc.sleepHours ?? prev.sleepHours,
        deepHours: inc.deepHours ?? prev.deepHours,
        remHours: inc.remHours ?? prev.remHours,
        lightHours: inc.lightHours ?? prev.lightHours,
        sleepEfficiency: inc.sleepEfficiency ?? prev.sleepEfficiency,
        sleepPerformance: inc.sleepPerformance ?? prev.sleepPerformance,
        respiratoryRate: inc.respiratoryRate ?? prev.respiratoryRate,
        skinTemp: inc.skinTemp ?? prev.skinTemp,
        spo2: inc.spo2 ?? prev.spo2,
        calories: inc.calories ?? prev.calories,
      });
    }
  }

  const workoutMap = new Map<string, WorkoutRecord>();
  const workoutKey = (w: WorkoutRecord) =>
    `${w.date}|${w.sport}|${w.durationMin}|${w.strain}`;
  for (const w of existing.workouts) {
    workoutMap.set(workoutKey(w), w);
  }
  for (const w of incoming.workouts) {
    workoutMap.set(workoutKey(w), w);
  }

  return {
    ...existing,
    dataSource: 'whoop_api',
    updatedAt: nowIso,
    daily: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    workouts: Array.from(workoutMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    journal: existing.journal,
  };
}
