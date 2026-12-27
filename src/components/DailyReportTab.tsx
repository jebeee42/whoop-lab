import React, { useMemo, useState } from 'react';
import { Line } from 'react-chartjs-2';
import type { ChartData, ChartOptions } from 'chart.js';
import { ChevronLeft, ChevronRight, Activity, Heart, Moon, Flame, Wind, Thermometer } from 'lucide-react';
import type { DailyRecord, WorkoutRecord } from '../types/whoop';
import { formatHoursToHm } from '../lib/analytics';

interface DailyReportTabProps {
  daily: DailyRecord[];
  workouts: WorkoutRecord[];
}

function getZoneInfo(recovery: number | null) {
  if (recovery === null) {
    return { label: '无恢复数据', color: 'text-slate-400', ring: '#64748b', bg: 'bg-slate-500/15', border: 'border-slate-500/30' };
  }
  if (recovery >= 67) {
    return { label: '绿区 · 状态巅峰', color: 'text-emerald-400', ring: '#34d399', bg: 'bg-emerald-500/15', border: 'border-emerald-500/30' };
  }
  if (recovery >= 34) {
    return { label: '黄区 · 适度恢复', color: 'text-amber-400', ring: '#f59e0b', bg: 'bg-amber-500/15', border: 'border-amber-500/30' };
  }
  return { label: '红区 · 亟需休整', color: 'text-rose-400', ring: '#f43f5e', bg: 'bg-rose-500/15', border: 'border-rose-500/30' };
}

export const DailyReportTab: React.FC<DailyReportTabProps> = ({ daily, workouts }) => {
  const validDays = useMemo(
    () => daily.filter((d) => d.recovery !== null || d.hrv !== null),
    [daily]
  );

  const [selectedIdx, setSelectedIdx] = useState<number>(() => Math.max(0, validDays.length - 1));
  const safeIdx = Math.min(selectedIdx, Math.max(0, validDays.length - 1));
  const current = validDays[safeIdx];

  const baseline30 = useMemo(() => {
    const slice = validDays.slice(Math.max(0, safeIdx - 30), safeIdx);
    const mean = (arr: (number | null)[]) => {
      const nums = arr.filter((v): v is number => v !== null);
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    };
    return {
      hrv: mean(slice.map((d) => d.hrv)),
      rhr: mean(slice.map((d) => d.rhr)),
      recovery: mean(slice.map((d) => d.recovery)),
      sleep: mean(slice.map((d) => d.sleepHours)),
      strain: mean(slice.map((d) => d.strain)),
    };
  }, [validDays, safeIdx]);

  const dayWorkouts = useMemo(() => {
    if (!current) return [];
    return workouts.filter((w) => w.date === current.date);
  }, [workouts, current]);

  const recent14 = useMemo(() => {
    const start = Math.max(0, safeIdx - 13);
    return validDays.slice(start, safeIdx + 1);
  }, [validDays, safeIdx]);

  const chart14Data: ChartData<'line'> = useMemo(
    () => ({
      labels: recent14.map((d) => d.date.slice(5)),
      datasets: [
        {
          label: 'HRV (ms)',
          data: recent14.map((d) => d.hrv),
          borderColor: '#34d399',
          backgroundColor: 'rgba(52, 211, 153, 0.12)',
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          pointRadius: 3,
          yAxisID: 'y',
        },
        {
          label: 'Recovery (%)',
          data: recent14.map((d) => d.recovery),
          borderColor: '#f8fafc',
          borderDash: [4, 4],
          tension: 0.35,
          borderWidth: 1.8,
          pointRadius: 2.5,
          yAxisID: 'y1',
        },
      ],
    }),
    [recent14]
  );

  const chart14Options: ChartOptions<'line'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8 },
        },
        tooltip: {
          backgroundColor: 'rgba(9, 16, 13, 0.96)',
          borderColor: 'rgba(52, 211, 153, 0.25)',
          borderWidth: 1,
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#6b7f75' } },
        y: {
          position: 'left',
          title: { display: true, text: 'HRV ms', color: '#34d399' },
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: { color: '#34d399' },
        },
        y1: {
          position: 'right',
          min: 0,
          max: 100,
          title: { display: true, text: 'Recovery %', color: '#cbd5e1' },
          grid: { drawOnChartArea: false },
          ticks: { color: '#cbd5e1' },
        },
      },
    }),
    []
  );

  if (!current) {
    return (
      <div className="lab-card rounded-2xl p-10 text-center text-sm text-slate-400">
        暂无每日生理记录，请先导入你的 WHOOP 数据。
      </div>
    );
  }

  const zone = getZoneInfo(current.recovery);
  const recPct = current.recovery ?? 0;
  const circumference = 2 * Math.PI * 52;
  const dashOffset = circumference - (recPct / 100) * circumference;

  const hrvVsBase =
    current.hrv !== null && baseline30.hrv !== null
      ? Math.round((current.hrv - baseline30.hrv) * 10) / 10
      : null;
  const rhrVsBase =
    current.rhr !== null && baseline30.rhr !== null
      ? Math.round((current.rhr - baseline30.rhr) * 10) / 10
      : null;

  // Deterministic Chinese daily report narrative
  const narrative = (() => {
    const parts: string[] = [];
    if (current.recovery !== null) {
      if (current.recovery >= 67) {
        parts.push(`今日 Recovery 达到 ${current.recovery}%，自主神经系统恢复充沛，适合安排高强度力量或间歇训练（建议目标 Strain 13–17）。`);
      } else if (current.recovery >= 34) {
        parts.push(`今日 Recovery 为 ${current.recovery}%，处于稳定适应区间，建议维持中等有氧或常规技术训练（建议目标 Strain 9–13）。`);
      } else {
        parts.push(`今日 Recovery 仅 ${current.recovery}%，交感神经压力偏高，建议转为低强度拉伸、散步或主动休息日，今晚提前 45 分钟入睡。`);
      }
    }
    if (hrvVsBase !== null) {
      parts.push(
        hrvVsBase >= 0
          ? `HRV 高于近 30 日均值 +${hrvVsBase} ms，副交感活性表现优异。`
          : `HRV 低于近 30 日均值 ${hrvVsBase} ms，需留意疲劳累积或晚间饮食/咖啡因影响。`
      );
    }
    if (current.sleepHours !== null && current.deepHours !== null && current.remHours !== null) {
      const restPct = Math.round(((current.deepHours + current.remHours) / Math.max(0.1, current.sleepHours)) * 100);
      parts.push(`主睡眠 ${formatHoursToHm(current.sleepHours)}，其中深睡 + REM 占比 ${restPct}%。`);
    }
    return parts.join(' ');
  })();

  const totalSleepForBar = Math.max(
    0.1,
    (current.deepHours ?? 0) + (current.remHours ?? 0) + (current.lightHours ?? 0)
  );
  const deepW = ((current.deepHours ?? 0) / totalSleepForBar) * 100;
  const remW = ((current.remHours ?? 0) / totalSleepForBar) * 100;
  const lightW = Math.max(0, 100 - deepW - remW);

  return (
    <div className="space-y-6">
      {/* Date Navigation Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">每日身体状态诊断报告</h2>
          <p className="text-xs text-slate-400">对比近 30 天滚动基线，量化当日恢复力与训练窗口</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
            disabled={safeIdx === 0}
            className="rounded-xl border border-white/10 bg-[#0d1612] p-2 text-slate-300 transition hover:border-emerald-400/40 disabled:opacity-35"
            title="前一天"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            value={safeIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
            className="font-mono-num rounded-xl border border-white/10 bg-[#0d1612] px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-emerald-400/50"
          >
            {validDays
              .slice()
              .reverse()
              .slice(0, 90)
              .map((d, revIdx) => {
                const realIdx = validDays.length - 1 - revIdx;
                return (
                  <option key={d.date} value={realIdx}>
                    {d.date} {realIdx === validDays.length - 1 ? '(最新)' : ''}
                  </option>
                );
              })}
          </select>

          <button
            type="button"
            onClick={() => setSelectedIdx((i) => Math.min(validDays.length - 1, i + 1))}
            disabled={safeIdx >= validDays.length - 1}
            className="rounded-xl border border-white/10 bg-[#0d1612] p-2 text-slate-300 transition hover:border-emerald-400/40 disabled:opacity-35"
            title="后一天"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Hero Recovery Ring + Diagnostic Summary */}
      <div className="lab-card grid grid-cols-1 items-center gap-6 rounded-2xl p-6 lg:grid-cols-12">
        <div className="flex flex-col items-center justify-center lg:col-span-3">
          <div className="relative flex h-36 w-36 items-center justify-center">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="9"
              />
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke={zone.ring}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute flex flex-col items-center">
              <span className="font-mono-num text-3xl font-bold text-slate-50">
                {current.recovery !== null ? `${current.recovery}%` : '--'}
              </span>
              <span className="text-[11px] uppercase tracking-wider text-slate-400">Recovery</span>
            </div>
          </div>
          <span
            className={`mt-3 rounded-full border px-3 py-1 text-xs font-medium ${zone.bg} ${zone.border} ${zone.color}`}
          >
            {zone.label}
          </span>
        </div>

        <div className="space-y-4 lg:col-span-9">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-num rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
              {current.date}
            </span>
            <span className="text-xs text-slate-400">每日自动迭代简报</span>
          </div>

          <p className="text-sm leading-relaxed text-slate-200">{narrative}</p>

          {/* 4 Daily Core Metrics vs 30d Baseline */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-white/5 bg-black/25 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Activity className="h-3.5 w-3.5 text-emerald-400" /> HRV
              </div>
              <div className="font-mono-num mt-1.5 text-xl font-bold text-slate-50">
                {current.hrv ?? '--'} <span className="text-xs font-normal text-slate-400">ms</span>
              </div>
              <div className={`font-mono-num mt-1 text-[11px] ${(hrvVsBase ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {hrvVsBase !== null ? `较30日 ${hrvVsBase >= 0 ? '+' : ''}${hrvVsBase}` : '基线计算中'}
              </div>
            </div>

            <div className="rounded-xl border border-white/5 bg-black/25 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Heart className="h-3.5 w-3.5 text-amber-400" /> 静息心率
              </div>
              <div className="font-mono-num mt-1.5 text-xl font-bold text-slate-50">
                {current.rhr ?? '--'} <span className="text-xs font-normal text-slate-400">bpm</span>
              </div>
              <div className={`font-mono-num mt-1 text-[11px] ${(rhrVsBase ?? 0) <= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {rhrVsBase !== null ? `较30日 ${rhrVsBase > 0 ? '+' : ''}${rhrVsBase}` : '基线计算中'}
              </div>
            </div>

            <div className="rounded-xl border border-white/5 bg-black/25 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Moon className="h-3.5 w-3.5 text-sky-400" /> 实际睡眠
              </div>
              <div className="font-mono-num mt-1.5 text-xl font-bold text-slate-50">
                {formatHoursToHm(current.sleepHours)}
              </div>
              <div className="font-mono-num mt-1 text-[11px] text-slate-400">
                效率 {current.sleepEfficiency ?? '--'}% · 表现 {current.sleepPerformance ?? '--'}%
              </div>
            </div>

            <div className="rounded-xl border border-white/5 bg-black/25 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Flame className="h-3.5 w-3.5 text-orange-400" /> Day Strain
              </div>
              <div className="font-mono-num mt-1.5 text-xl font-bold text-slate-50">
                {current.strain?.toFixed(1) ?? '--'}
              </div>
              <div className="font-mono-num mt-1 text-[11px] text-slate-400">
                消耗 {current.calories ?? '--'} kcal
              </div>
            </div>
          </div>

          {/* Secondary Vitals Strip */}
          <div className="flex flex-wrap gap-4 border-t border-white/5 pt-3 text-xs text-slate-400">
            <span className="flex items-center gap-1.5 font-mono-num">
              <Wind className="h-3.5 w-3.5 text-teal-400" /> 呼吸率 {current.respiratoryRate ?? '--'} rpm
            </span>
            <span className="flex items-center gap-1.5 font-mono-num">
              <Thermometer className="h-3.5 w-3.5 text-amber-300" /> 皮肤温度 {current.skinTemp ?? '--'} °C
            </span>
            <span className="font-mono-num">血氧 SpO2 {current.spo2 ?? '--'}%</span>
          </div>
        </div>
      </div>

      {/* Bottom 2-column: 14-day Trend + Sleep Structure & Workouts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lab-card rounded-2xl p-5 lg:col-span-7">
          <h3 className="text-sm font-semibold text-slate-100">近 14 日 HRV 与 Recovery 波动</h3>
          <p className="mt-0.5 text-xs text-slate-400">追踪短期超量恢复与疲劳拐点</p>
          <div className="mt-4 h-64">
            <Line data={chart14Data} options={chart14Options} />
          </div>
        </div>

        <div className="space-y-5 lg:col-span-5">
          {/* Sleep Architecture */}
          <div className="lab-card rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-slate-100">睡眠结构拆解</h3>
            <div className="mt-3 flex h-3.5 overflow-hidden rounded-full bg-white/5">
              <div style={{ width: `${deepW}%` }} className="bg-purple-500" title="深睡" />
              <div style={{ width: `${remW}%` }} className="bg-sky-400" title="REM" />
              <div style={{ width: `${lightW}%` }} className="bg-slate-600" title="浅睡" />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 font-mono-num text-xs">
              <div>
                <span className="inline-block h-2 w-2 rounded-full bg-purple-500" /> 深睡{' '}
                <strong className="text-slate-100">{formatHoursToHm(current.deepHours)}</strong>
              </div>
              <div>
                <span className="inline-block h-2 w-2 rounded-full bg-sky-400" /> REM{' '}
                <strong className="text-slate-100">{formatHoursToHm(current.remHours)}</strong>
              </div>
              <div>
                <span className="inline-block h-2 w-2 rounded-full bg-slate-500" /> 浅睡{' '}
                <strong className="text-slate-100">{formatHoursToHm(current.lightHours)}</strong>
              </div>
            </div>
          </div>

          {/* Workouts on this day */}
          <div className="lab-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">当日训练记录</h3>
              <span className="font-mono-num text-xs text-slate-400">{dayWorkouts.length} 次</span>
            </div>
            {dayWorkouts.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">当日无记录运动，属于主动恢复日。</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {dayWorkouts.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl border border-white/5 bg-black/25 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-100">{w.sport}</div>
                      <div className="font-mono-num text-[11px] text-slate-400">
                        {w.durationMin} 分钟 · {w.calories} kcal
                        {w.avgHr ? ` · 均心率 ${w.avgHr}` : ''}
                      </div>
                    </div>
                    <div className="font-mono-num rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                      Strain {w.strain.toFixed(1)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
