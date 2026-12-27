import type { DailyRecord, JournalEntry, MonthlySummary, WorkoutRecord } from '../types/whoop';

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function round1(v: number | null): number | null {
  return v === null ? null : Math.round(v * 10) / 10;
}

function round2(v: number | null): number | null {
  return v === null ? null : Math.round(v * 100) / 100;
}

export function formatHoursToHm(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return '--';
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h${String(m).padStart(2, '0')}m`;
}

export function computeMonthlySummaries(
  daily: DailyRecord[],
  workouts: WorkoutRecord[]
): {
  allMonths: MonthlySummary[];
  chartMonths: MonthlySummary[];
  sparseNotes: string[];
} {
  const monthBuckets = new Map<string, DailyRecord[]>();
  const workoutCounts = new Map<string, number>();

  for (const d of daily) {
    const m = d.date.slice(0, 7);
    const list = monthBuckets.get(m) || [];
    list.push(d);
    monthBuckets.set(m, list);
  }

  for (const w of workouts) {
    const m = w.date.slice(0, 7);
    workoutCounts.set(m, (workoutCounts.get(m) || 0) + 1);
  }

  const sortedKeys = Array.from(monthBuckets.keys()).sort();
  const lastKey = sortedKeys[sortedKeys.length - 1];
  const sparseNotes: string[] = [];

  const rawMonths: MonthlySummary[] = sortedKeys.map((month) => {
    const rows = monthBuckets.get(month) || [];
    const hrvs = rows.map((r) => r.hrv).filter((v): v is number => v !== null);
    const rhrs = rows.map((r) => r.rhr).filter((v): v is number => v !== null);
    const recs = rows.map((r) => r.recovery).filter((v): v is number => v !== null);
    const sleeps = rows.map((r) => r.sleepHours).filter((v): v is number => v !== null);
    const deeps = rows.map((r) => r.deepHours).filter((v): v is number => v !== null);
    const rems = rows.map((r) => r.remHours).filter((v): v is number => v !== null);
    const lights = rows.map((r) => r.lightHours).filter((v): v is number => v !== null);
    const strains = rows.map((r) => r.strain).filter((v): v is number => v !== null);

    const recCount = recs.length;
    const green = recs.filter((v) => v >= 67).length;
    const yellow = recs.filter((v) => v >= 34 && v < 67).length;
    const red = recs.filter((v) => v < 34).length;

    const greenPct = recCount > 0 ? Math.round((green / recCount) * 1000) / 10 : 0;
    const yellowPct = recCount > 0 ? Math.round((yellow / recCount) * 1000) / 10 : 0;
    const redPct = recCount > 0 ? Math.max(0, Math.round((100 - greenPct - yellowPct) * 10) / 10) : 0;

    // Check if latest month is incomplete (e.g. < 28 days recorded)
    const isPartial = month === lastKey && rows.length < 28;
    const isSparse = recCount < 5;
    if (isSparse) {
      sparseNotes.push(`${month} 仅有 ${rows.length} 个周期、${recCount} 天恢复数据，未纳入主要图表`);
    }

    return {
      month,
      label: isPartial ? `${month}*` : month,
      totalDays: rows.length,
      recoveryDays: recCount,
      avgHrv: round1(avg(hrvs)),
      avgRhr: round1(avg(rhrs)),
      avgRecovery: round1(avg(recs)),
      greenPct,
      yellowPct,
      redPct,
      avgSleepHours: round2(avg(sleeps)),
      avgDeepHours: round2(avg(deeps)),
      avgRemHours: round2(avg(rems)),
      avgLightHours: round2(avg(lights)),
      avgStrain: round1(avg(strains)),
      workoutCount: workoutCounts.get(month) || 0,
      isPartial,
      isSparse,
      momHrv: null,
      momRhr: null,
      momRecovery: null,
      momSleepHours: null,
      momStrain: null,
      momWorkouts: null,
    };
  });

  const chartMonths = rawMonths.filter((m) => !m.isSparse);
  for (let i = 1; i < chartMonths.length; i++) {
    const cur = chartMonths[i];
    const prev = chartMonths[i - 1];
    cur.momHrv = cur.avgHrv !== null && prev.avgHrv !== null ? round1(cur.avgHrv - prev.avgHrv) : null;
    cur.momRhr = cur.avgRhr !== null && prev.avgRhr !== null ? round1(cur.avgRhr - prev.avgRhr) : null;
    cur.momRecovery =
      cur.avgRecovery !== null && prev.avgRecovery !== null ? round1(cur.avgRecovery - prev.avgRecovery) : null;
    cur.momSleepHours =
      cur.avgSleepHours !== null && prev.avgSleepHours !== null
        ? round2(cur.avgSleepHours - prev.avgSleepHours)
        : null;
    cur.momStrain =
      cur.avgStrain !== null && prev.avgStrain !== null ? round1(cur.avgStrain - prev.avgStrain) : null;
    cur.momWorkouts = cur.workoutCount - prev.workoutCount;
  }

  return { allMonths: rawMonths, chartMonths, sparseNotes };
}

export interface PeriodStats {
  avgHrv: number;
  avgRhr: number;
  avgRecovery: number;
  avgSleepHours: number;
  avgDeepHours: number;
  avgRemHours: number;
  avgStrain: number;
  workoutsPerMonth: number;
  greenPct: number;
  days: number;
}

export function computePeriodStats(
  daily: DailyRecord[],
  workouts: WorkoutRecord[]
): PeriodStats {
  const hrvs = daily.map((r) => r.hrv).filter((v): v is number => v !== null);
  const rhrs = daily.map((r) => r.rhr).filter((v): v is number => v !== null);
  const recs = daily.map((r) => r.recovery).filter((v): v is number => v !== null);
  const sleeps = daily.map((r) => r.sleepHours).filter((v): v is number => v !== null);
  const deeps = daily.map((r) => r.deepHours).filter((v): v is number => v !== null);
  const rems = daily.map((r) => r.remHours).filter((v): v is number => v !== null);
  const strains = daily.map((r) => r.strain).filter((v): v is number => v !== null);

  const dateSet = new Set(daily.map((d) => d.date));
  const matchedWorkouts = workouts.filter((w) => dateSet.has(w.date));
  const monthsSpan = Math.max(1 / 30, daily.length / 30.4);
  const greenCount = recs.filter((v) => v >= 67).length;

  return {
    avgHrv: round1(avg(hrvs)) ?? 0,
    avgRhr: round1(avg(rhrs)) ?? 0,
    avgRecovery: round1(avg(recs)) ?? 0,
    avgSleepHours: round2(avg(sleeps)) ?? 0,
    avgDeepHours: round2(avg(deeps)) ?? 0,
    avgRemHours: round2(avg(rems)) ?? 0,
    avgStrain: round1(avg(strains)) ?? 0,
    workoutsPerMonth: Math.round((matchedWorkouts.length / monthsSpan) * 10) / 10,
    greenPct: recs.length > 0 ? Math.round((greenCount / recs.length) * 1000) / 10 : 0,
    days: daily.length,
  };
}

export function computeSleepBuckets(daily: DailyRecord[]) {
  const defs = [
    { label: '< 5h', min: 0, max: 5 },
    { label: '5–6h', min: 5, max: 6 },
    { label: '6–7h', min: 6, max: 7 },
    { label: '7–8h', min: 7, max: 8 },
    { label: '> 8h', min: 8, max: 24 },
  ];
  return defs.map((b) => {
    const rows = daily.filter(
      (d) => d.sleepHours !== null && d.sleepHours >= b.min && d.sleepHours < b.max
    );
    return {
      label: b.label,
      count: rows.length,
      avgRecovery: round1(avg(rows.map((r) => r.recovery).filter((v): v is number => v !== null))) ?? 0,
      avgHrv: round1(avg(rows.map((r) => r.hrv).filter((v): v is number => v !== null))) ?? 0,
    };
  });
}

export function computeStrainNextDayImpact(daily: DailyRecord[]) {
  const defs = [
    { label: '低负荷 (<8)', min: 0, max: 8 },
    { label: '中负荷 (8-12)', min: 8, max: 12 },
    { label: '高负荷 (12-16)', min: 12, max: 16 },
    { label: '极限 (16+)', min: 16, max: 25 },
  ];
  return defs.map((b) => {
    const nextRecs: number[] = [];
    const nextHrvs: number[] = [];
    for (let i = 0; i < daily.length - 1; i++) {
      const st = daily[i].strain;
      if (st !== null && st >= b.min && st < b.max) {
        if (daily[i + 1].recovery !== null) nextRecs.push(daily[i + 1].recovery as number);
        if (daily[i + 1].hrv !== null) nextHrvs.push(daily[i + 1].hrv as number);
      }
    }
    return {
      label: b.label,
      count: nextRecs.length,
      nextRecovery: round1(avg(nextRecs)) ?? 0,
      nextHrv: round1(avg(nextHrvs)) ?? 0,
    };
  });
}

export function computeWeekdayRhythm(daily: DailyRecord[]) {
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const order = [1, 2, 3, 4, 5, 6, 0];
  return order.map((dow) => {
    const rows = daily.filter((d) => new Date(d.date + 'T00:00:00Z').getUTCDay() === dow);
    return {
      day: names[dow],
      avgRecovery: round1(avg(rows.map((r) => r.recovery).filter((v): v is number => v !== null))) ?? 0,
      avgHrv: round1(avg(rows.map((r) => r.hrv).filter((v): v is number => v !== null))) ?? 0,
      avgSleep: round2(avg(rows.map((r) => r.sleepHours).filter((v): v is number => v !== null))) ?? 0,
      avgStrain: round1(avg(rows.map((r) => r.strain).filter((v): v is number => v !== null))) ?? 0,
    };
  });
}

export function computeJournalImpacts(daily: DailyRecord[], journal: JournalEntry[]) {
  if (journal.length === 0) return [];
  const dailyByDate = new Map(daily.map((d) => [d.date, d]));
  const byQ = new Map<string, { yesRec: number[]; noRec: number[]; yesHrv: number[]; noHrv: number[] }>();

  for (const j of journal) {
    const rec = dailyByDate.get(j.date);
    if (!rec || rec.recovery === null) continue;
    let bucket = byQ.get(j.question);
    if (!bucket) {
      bucket = { yesRec: [], noRec: [], yesHrv: [], noHrv: [] };
      byQ.set(j.question, bucket);
    }
    if (j.answeredYes) {
      bucket.yesRec.push(rec.recovery);
      if (rec.hrv !== null) bucket.yesHrv.push(rec.hrv);
    } else {
      bucket.noRec.push(rec.recovery);
      if (rec.hrv !== null) bucket.noHrv.push(rec.hrv);
    }
  }

  return Array.from(byQ.entries())
    .filter(([, b]) => b.yesRec.length >= 5 && b.noRec.length >= 5)
    .map(([question, b]) => {
      const recDelta = round1((avg(b.yesRec) ?? 0) - (avg(b.noRec) ?? 0)) ?? 0;
      const hrvDelta = round1((avg(b.yesHrv) ?? 0) - (avg(b.noHrv) ?? 0)) ?? 0;
      return {
        question,
        yesDays: b.yesRec.length,
        recDelta,
        hrvDelta,
      };
    })
    .sort((a, b) => Math.abs(b.recDelta) - Math.abs(a.recDelta));
}

export function computeSportBreakdown(workouts: WorkoutRecord[]) {
  const map = new Map<string, WorkoutRecord[]>();
  for (const w of workouts) {
    const list = map.get(w.sport) || [];
    list.push(w);
    map.set(w.sport, list);
  }
  return Array.from(map.entries())
    .map(([sport, list]) => ({
      sport,
      count: list.length,
      avgStrain: round1(avg(list.map((w) => w.strain))) ?? 0,
      avgDuration: Math.round(avg(list.map((w) => w.durationMin)) ?? 0),
      totalCalories: list.reduce((acc, w) => acc + w.calories, 0),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}

export function computeCombatScore(s: {
  avgHrv: number;
  avgRhr: number;
  avgRecovery: number;
  avgSleepHours: number;
  avgDeepHours: number;
  avgRemHours: number;
  avgStrain: number;
  workoutsPerMonth: number;
  greenPct: number;
}): { total: number; radar: number[] } {
  const hrvScore = Math.min(100, Math.max(15, (s.avgHrv / 110) * 100));
  const rhrScore = Math.min(100, Math.max(15, ((80 - s.avgRhr) / 36) * 100));
  const recScore = Math.min(100, Math.max(15, s.avgRecovery * 1.15));
  const sleepScore = Math.min(100, Math.max(15, (s.avgSleepHours / 8) * 100));
  const restorativeScore = Math.min(
    100,
    Math.max(15, ((s.avgDeepHours + s.avgRemHours) / 3.8) * 100)
  );
  const strainScore = Math.min(
    100,
    Math.max(15, (s.avgStrain / 15) * 60 + Math.min(40, (s.workoutsPerMonth / 40) * 40))
  );
  const radar = [
    Math.round(hrvScore),
    Math.round(rhrScore),
    Math.round(recScore),
    Math.round(sleepScore),
    Math.round(restorativeScore),
    Math.round(strainScore),
  ];
  const total = Math.round(radar.reduce((a, b) => a + b, 0) / radar.length);
  return { total, radar };
}
