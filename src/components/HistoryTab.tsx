import React, { useMemo, useState } from 'react';
import { Chart } from 'react-chartjs-2';
import type { ChartData, ChartOptions } from 'chart.js';
import type { DailyRecord, MonthlySummary, WorkoutRecord } from '../types/whoop';
import { computeMonthlySummaries, formatHoursToHm } from '../lib/analytics';
import { ExecutiveSummaryCard, MetricsGlossaryCard } from './SummaryAndGuide';

interface HistoryTabProps {
  daily: DailyRecord[];
  workouts: WorkoutRecord[];
}

type TrendMode = 'avg' | 'mom';
type RangeFilter = 'all' | '12m' | '6m';

function findExtremes(
  months: MonthlySummary[],
  getter: (m: MonthlySummary) => number | null
) {
  let maxM: MonthlySummary | null = null;
  let maxV = -Infinity;
  let minM: MonthlySummary | null = null;
  let minV = Infinity;
  for (const m of months) {
    const v = getter(m);
    if (v === null) continue;
    if (v > maxV) {
      maxV = v;
      maxM = m;
    }
    if (v < minV) {
      minV = v;
      minM = m;
    }
  }
  return { maxM, maxV, minM, minV };
}

export const HistoryTab: React.FC<HistoryTabProps> = ({ daily, workouts }) => {
  const [trendMode, setTrendMode] = useState<TrendMode>('avg');
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('all');

  const { chartMonths, sparseNotes } = useMemo(
    () => computeMonthlySummaries(daily, workouts),
    [daily, workouts]
  );

  const visibleMonths = useMemo(() => {
    if (rangeFilter === '12m') return chartMonths.slice(-12);
    if (rangeFilter === '6m') return chartMonths.slice(-6);
    return chartMonths;
  }, [chartMonths, rangeFilter]);

  const dateRangeLabel = useMemo(() => {
    if (daily.length === 0) return '暂无数据';
    const first = daily[0].date;
    const last = daily[daily.length - 1].date;
    return `${first} — ${last} · ${chartMonths.length} 个月`;
  }, [daily, chartMonths.length]);

  const firstM = visibleMonths[0];
  const lastM = visibleMonths[visibleMonths.length - 1];
  const spanLabel = firstM && lastM ? `${firstM.month} → ${lastM.month}` : '--';

  const hrvExt = useMemo(() => findExtremes(visibleMonths, (m) => m.avgHrv), [visibleMonths]);
  const rhrExt = useMemo(() => findExtremes(visibleMonths, (m) => m.avgRhr), [visibleMonths]);
  const recExt = useMemo(() => findExtremes(visibleMonths, (m) => m.avgRecovery), [visibleMonths]);
  const slpExt = useMemo(() => findExtremes(visibleMonths, (m) => m.avgSleepHours), [visibleMonths]);

  const labels = useMemo(() => visibleMonths.map((m) => m.label), [visibleMonths]);

  const commonTooltip = {
    backgroundColor: 'rgba(9, 16, 13, 0.96)',
    titleColor: '#ecfdf5',
    bodyColor: '#cbd5e1',
    borderColor: 'rgba(52, 211, 153, 0.28)',
    borderWidth: 1,
    padding: 10,
    cornerRadius: 10,
  };

  const commonGridColor = 'rgba(255, 255, 255, 0.055)';

  // Chart 1: HRV & RHR
  const hrvRhrData: ChartData<'line' | 'bar'> = useMemo(() => {
    if (trendMode === 'mom') {
      return {
        labels,
        datasets: [
          {
            type: 'bar' as const,
            label: 'HRV 环比 (ms)',
            data: visibleMonths.map((m) => m.momHrv ?? 0),
            backgroundColor: visibleMonths.map((m) =>
              (m.momHrv ?? 0) >= 0 ? 'rgba(52, 211, 153, 0.72)' : 'rgba(248, 113, 113, 0.65)'
            ),
            borderRadius: 4,
            yAxisID: 'y',
          },
          {
            type: 'line' as const,
            label: '静息心率环比 (bpm)',
            data: visibleMonths.map((m) => m.momRhr ?? 0),
            borderColor: '#f59e0b',
            backgroundColor: '#f59e0b',
            borderWidth: 2,
            tension: 0.35,
            pointRadius: 3.5,
            pointHoverRadius: 5,
            yAxisID: 'y1',
          },
        ],
      };
    }
    return {
      labels,
      datasets: [
        {
          type: 'line' as const,
          label: 'HRV',
          data: visibleMonths.map((m) => m.avgHrv),
          borderColor: '#34d399',
          backgroundColor: '#0c1511',
          borderWidth: 2.2,
          tension: 0.35,
          pointRadius: 3.5,
          pointBorderWidth: 2,
          pointBackgroundColor: '#0c1511',
          pointHoverRadius: 6,
          yAxisID: 'y',
        },
        {
          type: 'line' as const,
          label: '静息心率',
          data: visibleMonths.map((m) => m.avgRhr),
          borderColor: '#f59e0b',
          backgroundColor: '#f59e0b',
          borderWidth: 2.2,
          tension: 0.35,
          pointRadius: 3.5,
          pointHoverRadius: 6,
          yAxisID: 'y1',
        },
      ],
    };
  }, [labels, visibleMonths, trendMode]);

  const hrvRhrOptions: ChartOptions<'line' | 'bar'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', padding: 16, boxWidth: 8 },
        },
        tooltip: commonTooltip,
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { maxRotation: 0, autoSkipPadding: 18, color: '#6b7f75' },
        },
        y: {
          type: 'linear',
          position: 'left',
          title: { display: true, text: trendMode === 'avg' ? 'HRV ms' : 'HRV Δ ms', color: '#34d399' },
          grid: { color: commonGridColor },
          ticks: { color: '#34d399' },
        },
        y1: {
          type: 'linear',
          position: 'right',
          title: { display: true, text: trendMode === 'avg' ? 'RHR bpm' : 'RHR Δ bpm', color: '#f59e0b' },
          grid: { drawOnChartArea: false },
          ticks: { color: '#f59e0b' },
        },
      },
    }),
    [trendMode]
  );

  // Chart 2: Recovery & Zones
  const recoveryData: ChartData<'bar' | 'line'> = useMemo(() => {
    if (trendMode === 'mom') {
      return {
        labels,
        datasets: [
          {
            type: 'bar' as const,
            label: 'Recovery 月环比 (%)',
            data: visibleMonths.map((m) => m.momRecovery ?? 0),
            backgroundColor: visibleMonths.map((m) =>
              (m.momRecovery ?? 0) >= 0 ? 'rgba(52, 211, 153, 0.78)' : 'rgba(239, 68, 68, 0.68)'
            ),
            borderRadius: 4,
          },
        ],
      };
    }
    return {
      labels,
      datasets: [
        {
          type: 'line' as const,
          label: 'Recovery 月均值',
          data: visibleMonths.map((m) => m.avgRecovery),
          borderColor: '#f8fafc',
          backgroundColor: '#f8fafc',
          borderWidth: 2,
          tension: 0.3,
          pointRadius: 3.2,
          pointHoverRadius: 5.5,
          order: 0,
        },
        {
          type: 'bar' as const,
          label: '绿区',
          data: visibleMonths.map((m) => m.greenPct),
          backgroundColor: 'rgba(46, 139, 87, 0.85)',
          stack: 'zones',
          barPercentage: 0.72,
          categoryPercentage: 0.84,
          order: 1,
        },
        {
          type: 'bar' as const,
          label: '黄区',
          data: visibleMonths.map((m) => m.yellowPct),
          backgroundColor: 'rgba(154, 132, 66, 0.82)',
          stack: 'zones',
          barPercentage: 0.72,
          categoryPercentage: 0.84,
          order: 1,
        },
        {
          type: 'bar' as const,
          label: '红区',
          data: visibleMonths.map((m) => m.redPct),
          backgroundColor: 'rgba(140, 67, 71, 0.85)',
          stack: 'zones',
          barPercentage: 0.72,
          categoryPercentage: 0.84,
          order: 1,
        },
      ],
    };
  }, [labels, visibleMonths, trendMode]);

  const recoveryOptions: ChartOptions<'bar' | 'line'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', padding: 14, boxWidth: 8 },
        },
        tooltip: commonTooltip,
      },
      scales: {
        x: {
          stacked: trendMode === 'avg',
          grid: { display: false },
          ticks: { maxRotation: 0, autoSkipPadding: 18, color: '#6b7f75' },
        },
        y: {
          stacked: trendMode === 'avg',
          min: trendMode === 'avg' ? 0 : undefined,
          max: trendMode === 'avg' ? 100 : undefined,
          title: { display: true, text: trendMode === 'avg' ? '%' : 'Δ %', color: '#8fa399' },
          grid: { color: commonGridColor },
          ticks: { color: '#7a8f85' },
        },
      },
    }),
    [trendMode]
  );

  // Chart 3: Sleep Duration & Deep / REM
  const sleepData: ChartData<'bar' | 'line'> = useMemo(() => {
    if (trendMode === 'mom') {
      return {
        labels,
        datasets: [
          {
            type: 'bar' as const,
            label: '实际睡眠环比 (小时)',
            data: visibleMonths.map((m) => m.momSleepHours ?? 0),
            backgroundColor: visibleMonths.map((m) =>
              (m.momSleepHours ?? 0) >= 0 ? 'rgba(96, 165, 250, 0.75)' : 'rgba(248, 113, 113, 0.65)'
            ),
            borderRadius: 4,
          },
        ],
      };
    }
    return {
      labels,
      datasets: [
        {
          type: 'line' as const,
          label: '实际睡眠',
          data: visibleMonths.map((m) => m.avgSleepHours),
          borderColor: '#34d399',
          backgroundColor: '#34d399',
          borderWidth: 2,
          tension: 0.32,
          pointRadius: 3.2,
          pointHoverRadius: 5.5,
          order: 0,
        },
        {
          type: 'bar' as const,
          label: '深睡',
          data: visibleMonths.map((m) => m.avgDeepHours),
          backgroundColor: 'rgba(168, 85, 247, 0.84)',
          stack: 'sleep',
          barPercentage: 0.72,
          categoryPercentage: 0.84,
          order: 1,
        },
        {
          type: 'bar' as const,
          label: 'REM',
          data: visibleMonths.map((m) => m.avgRemHours),
          backgroundColor: 'rgba(96, 165, 250, 0.84)',
          stack: 'sleep',
          barPercentage: 0.72,
          categoryPercentage: 0.84,
          order: 1,
        },
      ],
    };
  }, [labels, visibleMonths, trendMode]);

  const sleepOptions: ChartOptions<'bar' | 'line'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', padding: 14, boxWidth: 8 },
        },
        tooltip: commonTooltip,
      },
      scales: {
        x: {
          stacked: trendMode === 'avg',
          grid: { display: false },
          ticks: { maxRotation: 0, autoSkipPadding: 18, color: '#6b7f75' },
        },
        y: {
          stacked: trendMode === 'avg',
          min: trendMode === 'avg' ? 0 : undefined,
          suggestedMax: trendMode === 'avg' ? 7 : undefined,
          title: { display: true, text: trendMode === 'avg' ? '小时' : 'Δ 小时', color: '#8fa399' },
          grid: { color: commonGridColor },
          ticks: { color: '#7a8f85' },
        },
      },
    }),
    [trendMode]
  );

  // Chart 4: Daily Strain & Workout Count
  const strainData: ChartData<'bar' | 'line'> = useMemo(() => {
    if (trendMode === 'mom') {
      return {
        labels,
        datasets: [
          {
            type: 'bar' as const,
            label: '运动次数环比',
            data: visibleMonths.map((m) => m.momWorkouts ?? 0),
            backgroundColor: 'rgba(75, 131, 195, 0.75)',
            borderRadius: 4,
            yAxisID: 'y1',
          },
          {
            type: 'line' as const,
            label: '日均 Strain 环比',
            data: visibleMonths.map((m) => m.momStrain ?? 0),
            borderColor: '#f59e0b',
            backgroundColor: '#f59e0b',
            borderWidth: 2,
            tension: 0.35,
            pointRadius: 3.2,
            yAxisID: 'y',
          },
        ],
      };
    }
    return {
      labels,
      datasets: [
        {
          type: 'line' as const,
          label: '日均 Strain',
          data: visibleMonths.map((m) => m.avgStrain),
          borderColor: '#f59e0b',
          backgroundColor: '#f59e0b',
          borderWidth: 2,
          tension: 0.32,
          pointRadius: 3.2,
          pointHoverRadius: 5.5,
          yAxisID: 'y',
          order: 0,
        },
        {
          type: 'bar' as const,
          label: '运动次数',
          data: visibleMonths.map((m) => m.workoutCount),
          backgroundColor: 'rgba(75, 131, 195, 0.82)',
          borderRadius: 4,
          barPercentage: 0.68,
          categoryPercentage: 0.84,
          yAxisID: 'y1',
          order: 1,
        },
      ],
    };
  }, [labels, visibleMonths, trendMode]);

  const strainOptions: ChartOptions<'bar' | 'line'> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { usePointStyle: true, pointStyle: 'circle', padding: 14, boxWidth: 8 },
        },
        tooltip: commonTooltip,
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { maxRotation: 0, autoSkipPadding: 18, color: '#6b7f75' },
        },
        y: {
          type: 'linear',
          position: 'left',
          min: trendMode === 'avg' ? 0 : undefined,
          suggestedMax: trendMode === 'avg' ? 14 : undefined,
          title: { display: true, text: trendMode === 'avg' ? 'Strain' : 'Δ Strain', color: '#f59e0b' },
          grid: { color: commonGridColor },
          ticks: { color: '#f59e0b' },
        },
        y1: {
          type: 'linear',
          position: 'right',
          min: trendMode === 'avg' ? 0 : undefined,
          title: { display: true, text: trendMode === 'avg' ? '运动次数' : 'Δ 次数', color: '#60a5fa' },
          grid: { drawOnChartArea: false },
          ticks: { color: '#60a5fa' },
        },
      },
    }),
    [trendMode]
  );

  // KPI Card helpers
  const hrvDelta =
    firstM?.avgHrv != null && lastM?.avgHrv != null
      ? Math.round((lastM.avgHrv - firstM.avgHrv) * 10) / 10
      : null;
  const hrvPct =
    hrvDelta != null && firstM?.avgHrv
      ? Math.round((hrvDelta / firstM.avgHrv) * 1000) / 10
      : null;

  const rhrDelta =
    firstM?.avgRhr != null && lastM?.avgRhr != null
      ? Math.round((lastM.avgRhr - firstM.avgRhr) * 10) / 10
      : null;
  const rhrPct =
    rhrDelta != null && firstM?.avgRhr
      ? Math.round((rhrDelta / firstM.avgRhr) * 1000) / 10
      : null;

  const recDelta =
    firstM?.avgRecovery != null && lastM?.avgRecovery != null
      ? Math.round((lastM.avgRecovery - firstM.avgRecovery) * 10) / 10
      : null;
  const recPct =
    recDelta != null && firstM?.avgRecovery
      ? Math.round((recDelta / firstM.avgRecovery) * 1000) / 10
      : null;

  const slpDeltaMin =
    firstM?.avgSleepHours != null && lastM?.avgSleepHours != null
      ? Math.round((lastM.avgSleepHours - firstM.avgSleepHours) * 60)
      : null;
  const slpPct =
    firstM?.avgSleepHours && lastM?.avgSleepHours
      ? Math.round(((lastM.avgSleepHours - firstM.avgSleepHours) / firstM.avgSleepHours) * 1000) / 10
      : null;

  return (
    <div className="space-y-8">
      {/* Section 1: 身体变化总览 */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight text-slate-100">身体变化总览</h2>
          <span className="font-mono-num text-xs text-slate-400">{dateRangeLabel}</span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Card 1: HRV */}
          <div className="lab-card lab-card-hover rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>HRV</span>
              <span className="font-mono-num text-[11px] text-slate-500">{spanLabel}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-lg font-medium text-slate-400">
                {firstM?.avgHrv?.toFixed(1) ?? '--'}
              </span>
              <span className="text-amber-400">→</span>
              <span className="text-3xl font-bold tracking-tight text-slate-50">
                {lastM?.avgHrv?.toFixed(1) ?? '--'}
              </span>
              <span className="text-xs text-slate-400">ms</span>
            </div>
            <div
              className={`mt-2 font-mono-num text-xs font-medium ${
                (hrvDelta ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {hrvDelta != null
                ? `${hrvDelta >= 0 ? '+' : ''}${hrvDelta.toFixed(1)} ms (${hrvPct != null && hrvPct >= 0 ? '+' : ''}${hrvPct?.toFixed(1)}%)`
                : '--'}
            </div>
            <div className="mt-4 space-y-1 border-t border-white/5 pt-3 font-mono-num text-xs text-slate-400">
              <div>
                最高 {hrvExt.maxM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(hrvExt.maxV) ? hrvExt.maxV.toFixed(1) : '--'}
                </span>
              </div>
              <div>
                最低 {hrvExt.minM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(hrvExt.minV) ? hrvExt.minV.toFixed(1) : '--'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: 静息心率 */}
          <div className="lab-card lab-card-hover rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>静息心率</span>
              <span className="font-mono-num text-[11px] text-slate-500">{spanLabel}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-lg font-medium text-slate-400">
                {firstM?.avgRhr?.toFixed(1) ?? '--'}
              </span>
              <span className="text-amber-400">→</span>
              <span className="text-3xl font-bold tracking-tight text-slate-50">
                {lastM?.avgRhr?.toFixed(1) ?? '--'}
              </span>
              <span className="text-xs text-slate-400">bpm</span>
            </div>
            <div
              className={`mt-2 font-mono-num text-xs font-medium ${
                (rhrDelta ?? 0) <= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {rhrDelta != null
                ? `${rhrDelta > 0 ? '+' : ''}${rhrDelta.toFixed(1)} bpm (${rhrPct != null && rhrPct > 0 ? '+' : ''}${rhrPct?.toFixed(1)}%)`
                : '--'}
            </div>
            <div className="mt-4 space-y-1 border-t border-white/5 pt-3 font-mono-num text-xs text-slate-400">
              <div>
                最高 {rhrExt.maxM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(rhrExt.maxV) ? rhrExt.maxV.toFixed(1) : '--'}
                </span>
              </div>
              <div>
                最低 {rhrExt.minM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(rhrExt.minV) ? rhrExt.minV.toFixed(1) : '--'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Recovery */}
          <div className="lab-card lab-card-hover rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Recovery</span>
              <span className="font-mono-num text-[11px] text-slate-500">{spanLabel}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-lg font-medium text-slate-400">
                {firstM?.avgRecovery?.toFixed(1) ?? '--'}
              </span>
              <span className="text-amber-400">→</span>
              <span className="text-3xl font-bold tracking-tight text-slate-50">
                {lastM?.avgRecovery?.toFixed(1) ?? '--'}
              </span>
              <span className="text-xs text-slate-400">%</span>
            </div>
            <div
              className={`mt-2 font-mono-num text-xs font-medium ${
                (recDelta ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {recDelta != null
                ? `${recDelta >= 0 ? '+' : ''}${recDelta.toFixed(1)} 个百分点 (${recPct != null && recPct >= 0 ? '+' : ''}${recPct?.toFixed(1)}%)`
                : '--'}
            </div>
            <div className="mt-4 space-y-1 border-t border-white/5 pt-3 font-mono-num text-xs text-slate-400">
              <div>
                最高 {recExt.maxM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(recExt.maxV) ? recExt.maxV.toFixed(1) : '--'}
                </span>
              </div>
              <div>
                最低 {recExt.minM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(recExt.minV) ? recExt.minV.toFixed(1) : '--'}
                </span>
              </div>
            </div>
          </div>

          {/* Card 4: 实际睡眠 */}
          <div className="lab-card lab-card-hover rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>实际睡眠</span>
              <span className="font-mono-num text-[11px] text-slate-500">{spanLabel}</span>
            </div>
            <div className="mt-3 flex items-baseline gap-2 font-mono-num">
              <span className="text-lg font-medium text-slate-400">
                {formatHoursToHm(firstM?.avgSleepHours ?? null)}
              </span>
              <span className="text-amber-400">→</span>
              <span className="text-3xl font-bold tracking-tight text-slate-50">
                {formatHoursToHm(lastM?.avgSleepHours ?? null)}
              </span>
            </div>
            <div
              className={`mt-2 font-mono-num text-xs font-medium ${
                (slpDeltaMin ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {slpDeltaMin != null
                ? `${slpDeltaMin >= 0 ? '+' : ''}${slpDeltaMin} 分钟 (${slpPct != null && slpPct >= 0 ? '+' : ''}${slpPct?.toFixed(1)}%)`
                : '--'}
            </div>
            <div className="mt-4 space-y-1 border-t border-white/5 pt-3 font-mono-num text-xs text-slate-400">
              <div>
                最高 {slpExt.maxM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(slpExt.maxV) ? formatHoursToHm(slpExt.maxV) : '--'}
                </span>
              </div>
              <div>
                最低 {slpExt.minM?.month ?? '--'} ·{' '}
                <span className="font-semibold text-slate-200">
                  {Number.isFinite(slpExt.minV) ? formatHoursToHm(slpExt.minV) : '--'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 1.5: 阶段身体数据综合总结 */}
      <ExecutiveSummaryCard
        daily={daily}
        workouts={workouts}
        visibleMonths={visibleMonths}
      />

      {/* Section 2: 月度趋势 */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-slate-100">月度趋势</h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/10 bg-[#0d1612] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTrendMode('avg')}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  trendMode === 'avg'
                    ? 'bg-emerald-400 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                月均值
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('mom')}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  trendMode === 'mom'
                    ? 'bg-emerald-400 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                月环比变化
              </button>
            </div>

            <select
              value={rangeFilter}
              onChange={(e) => setRangeFilter(e.target.value as RangeFilter)}
              className="rounded-xl border border-white/10 bg-[#0d1612] px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-emerald-400/50"
            >
              <option value="all">全部月份</option>
              <option value="12m">近 12 个月</option>
              <option value="6m">近 6 个月</option>
            </select>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-slate-400">
          历史变化按自然月平均值展示。睡眠分桶、运动及负荷关联先计算各月均值，再对各月等权平均。* 表示未完整结束的月份。
          {sparseNotes.length > 0 ? ` ${sparseNotes.join('；')}。` : ''}
        </p>

        {/* 2x2 Charts Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Chart 1 */}
          <div className="lab-card rounded-2xl p-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-slate-100">HRV 与静息心率</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {trendMode === 'avg'
                  ? 'HRV（左轴·绿）与静息心率（右轴·橙）的月平均值'
                  : 'HRV 与静息心率较上月的环比变化量'}
              </p>
            </div>
            <div className="h-72">
              <Chart type="line" data={hrvRhrData} options={hrvRhrOptions} />
            </div>
          </div>

          {/* Chart 2 */}
          <div className="lab-card rounded-2xl p-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-slate-100">Recovery 与恢复区间</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {trendMode === 'avg'
                  ? '柱形为绿 / 黄 / 红区占比，折线为 Recovery 月均值'
                  : '月均 Recovery 得分的环比变化（百分点）'}
              </p>
            </div>
            <div className="h-72">
              <Chart type="bar" data={recoveryData} options={recoveryOptions} />
            </div>
          </div>

          {/* Chart 3 */}
          <div className="lab-card rounded-2xl p-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-slate-100">睡眠时长与深睡 / REM</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {trendMode === 'avg'
                  ? '主睡眠，不包含小睡；单位：小时'
                  : '月均主睡眠时长的环比变化（小时）'}
              </p>
            </div>
            <div className="h-72">
              <Chart type="bar" data={sleepData} options={sleepOptions} />
            </div>
          </div>

          {/* Chart 4 */}
          <div className="lab-card rounded-2xl p-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold text-slate-100">日均 Strain 与训练次数</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                {trendMode === 'avg'
                  ? '日 Strain 月均值（左轴·橙）与每月运动次数（右轴·蓝）'
                  : '日均 Strain 与月运动次数的环比变化'}
              </p>
            </div>
            <div className="h-72">
              <Chart type="bar" data={strainData} options={strainOptions} />
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: WHOOP 核心指标含义速查手册 */}
      <MetricsGlossaryCard />
    </div>
  );
};
