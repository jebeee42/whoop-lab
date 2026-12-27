import type { DailyRecord, JournalEntry, WhoopDataset, WorkoutRecord } from '../types/whoop';

// Deterministic pseudo-random generator for reproducible realistic demo data
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function generateDemoDataset(): WhoopDataset {
  const rand = mulberry32(422026);
  const start = new Date('2025-02-26T00:00:00Z');
  const end = new Date('2026-12-27T00:00:00Z');

  const daily: DailyRecord[] = [];
  const workouts: WorkoutRecord[] = [];
  const journal: JournalEntry[] = [];

  const sports = [
    { name: '力量训练', weight: 0.32, strainMin: 7.5, strainMax: 13.5, durMin: 40, durMax: 75 },
    { name: '户外跑步', weight: 0.28, strainMin: 10.5, strainMax: 17.5, durMin: 30, durMax: 65 },
    { name: '室内骑行', weight: 0.16, strainMin: 9.0, strainMax: 15.8, durMin: 35, durMax: 60 },
    { name: 'HIIT 间歇', weight: 0.10, strainMin: 12.0, strainMax: 18.2, durMin: 25, durMax: 45 },
    { name: '拉伸恢复', weight: 0.08, strainMin: 4.2, strainMax: 7.0, durMin: 20, durMax: 40 },
    { name: '网球 / 羽球', weight: 0.06, strainMin: 10.0, strainMax: 16.0, durMin: 50, durMax: 90 },
  ];

  const habitDefs = [
    { q: '睡前 2 小时内进食', prob: 0.24, recEffect: -9, hrvEffect: -6 },
    { q: '午后摄入咖啡因', prob: 0.35, recEffect: -4, hrvEffect: -3 },
    { q: '补充镁元素 / 电解质', prob: 0.42, recEffect: +7, hrvEffect: +5 },
    { q: '睡前拉伸或冥想', prob: 0.38, recEffect: +8, hrvEffect: +6 },
    { q: '饮酒', prob: 0.11, recEffect: -18, hrvEffect: -14 },
    { q: '晨间户外日照 15 分钟', prob: 0.48, recEffect: +6, hrvEffect: +4 },
  ];

  const totalDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;

  for (let i = 0; i < totalDays; i++) {
    const dt = new Date(start.getTime() + i * 86400000);
    const dateStr = dt.toISOString().slice(0, 10);
    const dow = dt.getUTCDay(); // 0=Sun..6=Sat
    const progress = i / Math.max(1, totalDays - 1);

    // First 2 days in Feb 2025 have cycles but no recovery (matches screenshot note)
    if (dateStr < '2025-03-01') {
      daily.push({
        date: dateStr,
        hrv: null,
        rhr: null,
        recovery: null,
        strain: round1(7.2 + rand() * 3),
        sleepHours: round2(5.4 + rand() * 0.8),
        deepHours: round2(1.1 + rand() * 0.4),
        remHours: round2(1.3 + rand() * 0.4),
        lightHours: round2(2.8 + rand() * 0.6),
        sleepEfficiency: 84,
        sleepPerformance: 72,
        respiratoryRate: 14.8,
        skinTemp: 33.4,
        spo2: 96.5,
        calories: 2150,
      });
      continue;
    }

    // Smooth seasonal + transformation waves matching the reference chart story
    const wave = Math.sin(progress * Math.PI * 6.5) * 8 + Math.cos(progress * Math.PI * 3.1) * 5;
    const weekendBonus = dow === 0 || dow === 6 ? 1 : 0;

    // Simulate habits for the day
    let habitRecDelta = 0;
    let habitHrvDelta = 0;
    for (const h of habitDefs) {
      const yes = rand() < (h.q === '饮酒' ? (weekendBonus ? 0.18 : 0.06) : h.prob);
      journal.push({ date: dateStr, question: h.q, answeredYes: yes });
      if (yes) {
        habitRecDelta += h.recEffect;
        habitHrvDelta += h.hrvEffect;
      }
    }

    // Base trends over 22 months
    const baseHrv = 50 + progress * 38 + wave * 0.85 + (progress > 0.82 ? (progress - 0.82) * 45 : 0);
    const hrv = round1(
      clamp(baseHrv + habitHrvDelta * 0.55 + (rand() - 0.5) * 20, 28, 138)
    );

    const baseRhr = 66.5 - progress * 15.8 - wave * 0.16;
    const rhr = round1(
      clamp(baseRhr - habitHrvDelta * 0.12 + (rand() - 0.5) * 4.5, 44, 78)
    );

    const baseSleep = 5.55 + progress * 0.42 + (weekendBonus ? 0.55 : -0.08) + Math.sin(progress * Math.PI * 5) * 0.25;
    const sleepHours = round2(clamp(baseSleep + (rand() - 0.5) * 1.45, 3.8, 9.2));
    const deepHours = round2(clamp(sleepHours * (0.22 + progress * 0.03 + (rand() - 0.5) * 0.06), 0.55, 2.4));
    const remHours = round2(clamp(sleepHours * (0.24 + (rand() - 0.5) * 0.07), 0.6, 2.7));
    const lightHours = round2(Math.max(0.8, sleepHours - deepHours - remHours));

    const sleepEffect = (sleepHours - 5.8) * 7.5;
    const baseRec = 47 + progress * 21 + wave * 0.45;
    const recovery = Math.round(
      clamp(baseRec + sleepEffect + habitRecDelta * 0.65 + (rand() - 0.5) * 28, 12, 98)
    );

    // Workout frequency increases over time (from ~22/mo to ~50/mo)
    const workoutProb = 0.68 + progress * 0.62;
    let dayWorkoutCount = 0;
    if (rand() < Math.min(0.95, workoutProb)) dayWorkoutCount += 1;
    if (workoutProb > 0.9 && rand() < workoutProb - 0.72) dayWorkoutCount += 1;

    let maxWorkoutStrain = 0;
    for (let w = 0; w < dayWorkoutCount; w++) {
      let rPick = rand();
      let picked = sports[0];
      for (const s of sports) {
        rPick -= s.weight;
        if (rPick <= 0) {
          picked = s;
          break;
        }
      }
      const wStrain = round1(picked.strainMin + rand() * (picked.strainMax - picked.strainMin));
      const wDur = Math.round(picked.durMin + rand() * (picked.durMax - picked.durMin));
      const avgHr = Math.round(122 + wStrain * 2.4 + (rand() - 0.5) * 12);
      const maxHr = Math.min(194, avgHr + Math.round(18 + rand() * 20));
      const cals = Math.round(wDur * (5.8 + wStrain * 0.35));
      maxWorkoutStrain = Math.max(maxWorkoutStrain, wStrain);

      workouts.push({
        date: dateStr,
        sport: picked.name,
        strain: wStrain,
        durationMin: wDur,
        calories: cals,
        avgHr,
        maxHr,
      });
    }

    const baseStrain = 6.2 + (dayWorkoutCount > 0 ? maxWorkoutStrain * 0.42 : 0) + (progress > 0.75 ? 1.8 : 0);
    const strain = round1(clamp(baseStrain + (rand() - 0.5) * 3.8, 3.8, 19.6));

    daily.push({
      date: dateStr,
      hrv,
      rhr,
      recovery,
      strain,
      sleepHours,
      deepHours,
      remHours,
      lightHours,
      sleepEfficiency: Math.round(clamp(82 + progress * 7 + (rand() - 0.5) * 10, 68, 97)),
      sleepPerformance: Math.round(clamp(68 + (sleepHours - 5.5) * 14 + (rand() - 0.5) * 10, 42, 100)),
      respiratoryRate: round1(clamp(15.2 - progress * 1.1 + (rand() - 0.5) * 1.2, 12.2, 18.0)),
      skinTemp: round1(33.2 + (rand() - 0.5) * 1.1),
      spo2: round1(clamp(96.4 + (rand() - 0.5) * 2.4, 93.0, 99.5)),
      calories: Math.round(1850 + strain * 85 + (rand() - 0.5) * 220),
    });
  }

  return {
    labName: '我的 · Whoop 身体数据实验室',
    labEmoji: '⚡',
    timezone: 'UTC+08:00',
    dataSource: 'demo',
    updatedAt: '2026-12-27T06:09:00+08:00',
    daily,
    workouts,
    journal,
  };
}
