import React, { useMemo } from 'react';
import { Bar, Chart } from 'react-chartjs-2';
import type { ChartData, ChartOptions } from 'chart.js';
import { Sparkles, TrendingUp, TrendingDown } from 'lucide-react';
import type { DailyRecord, JournalEntry, WorkoutRecord } from '../types/whoop';
import {
  computeJournalImpacts,
  computeSleepBuckets,
  computeSportBreakdown,
  computeStrainNextDayImpact,
  computeWeekdayRhythm,
} from '../lib/analytics';

interface DeepDiveTabProps {
  daily: DailyRecord[];
  workouts: WorkoutRecord[];
  journal: JournalEntry[];
}

export const DeepDiveTab: React.FC<DeepDiveTabProps> = ({ daily, workouts, journal }) => {
  const sleepBuckets = useMemo(() => computeSleepBuckets(daily), [daily]);
  const strainImpacts = useMemo(() => computeStrainNextDayImpact(daily), [daily]);
  const weekdayRhythm = useMemo(() => computeWeekdayRhythm(daily), [daily]);
  const sportBreakdown = useMemo(() => computeSportBreakdown(workouts), [workouts]);
  const journalImpacts = useMemo(() => computeJournalImpacts(daily, journal), [daily, journal]);

  // Derive top automated body-law insights
  const bestSleepBucket = useMemo(() => {
    const valid = sleepBuckets.filter((b) => b.count >= 5);
    return valid.sort((a, b) => b.avgRecovery - a.avgRecovery)[0];
  }, [sleepBuckets]);

  const bestWeekday = useMemo(
    () => [...weekdayRhythm].sort((a, b) => b.avgRecovery - a.avgRecovery)[0],
    [weekdayRhythm]
  );

  const topPositiveHabit = useMemo(
    () => journalImpacts.filter((j) => j.recDelta > 0).sort((a, b) => b.recDelta - a.recDelta)[0],
    [journalImpacts]
  );

  const topNegativeHabit = useMemo(
    () => journalImpacts.filter((j) => j.recDelta < 0).sort((a, b) => a.recDelta - b.recDelta)[0],
    [journalImpacts]
  );

  const tooltipStyle = {
    backgroundColor: 'rgba(9, 16, 13, 0.96)',
    borderColor: 'rgba(52, 211, 153, 0.25)',
    borderWidth: 1,
    padding: 10,
  };

  // Chart 1: Sleep buckets vs Recovery & HRV
  const sleepChartData: ChartData<'bar' | 'line'> = {
    labels: sleepBuckets.map((b) => `${b.label} (${b.count}天)`),
    datasets: [
      {
        type: 'bar',
        label: '平均 Recovery (%)',
        data: sleepBuckets.map((b) => b.avgRecovery),
        backgroundColor: 'rgba(52, 211, 153, 0.72)',
        borderRadius: 6,
        yAxisID: 'y',
      },
      {
        type: 'line',
        label: '平均 HRV (ms)',
        data: sleepBuckets.map((b) => b.avgHrv),
        borderColor: '#60a5fa',
        backgroundColor: '#60a5fa',
        borderWidth: 2,
        tension: 0.3,
        pointRadius: 4,
        yAxisID: 'y1',
      },
    ],
  };

  const dualAxisOptions = (leftTitle: string, rightTitle: string): ChartOptions<'bar' | 'line'> => ({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8 } },
      tooltip: tooltipStyle,
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: '#7a8f85' } },
      y: {
        position: 'left',
        title: { display: true, text: leftTitle, color: '#34d399' },
        grid: { color: 'rgba(255,255,255,0.05)' },
        ticks: { color: '#34d399' },
      },
      y1: {
        position: 'right',
        title: { display: true, text: rightTitle, color: '#60a5fa' },
        grid: { drawOnChartArea: false },
        ticks: { color: '#60a5fa' },
      },
    },
  });

  // Chart 2: Prev-day Strain vs Next-day Recovery
  const strainChartData: ChartData<'bar' | 'line'> = {
    labels: strainImpacts.map((b) => b.label),
    datasets: [
      {
        type: 'bar',
        label: '次日 Recovery (%)',
        data: strainImpacts.map((b) => b.nextRecovery),
        backgroundColor: 'rgba(245, 158, 11, 0.72)',
        borderRadius: 6,
        yAxisID: 'y',
      },
      {
        type: 'line',
        label: '次日 HRV (ms)',
        data: strainImpacts.map((b) => b.nextHrv),
        borderColor: '#34d399',
        backgroundColor: '#34d399',
        borderWidth: 2,
        tension: 0.3,
        pointRadius: 4,
        yAxisID: 'y1',
      },
    ],
  };

  // Chart 3: Weekday Rhythm
  const weekdayChartData: ChartData<'bar' | 'line'> = {
    labels: weekdayRhythm.map((w) => w.day),
    datasets: [
      {
        type: 'bar',
        label: '平均 Recovery (%)',
        data: weekdayRhythm.map((w) => w.avgRecovery),
        backgroundColor: 'rgba(46, 139, 87, 0.78)',
        borderRadius: 6,
        yAxisID: 'y',
      },
      {
        type: 'line',
        label: '平均睡眠 (小时)',
        data: weekdayRhythm.map((w) => w.avgSleep),
        borderColor: '#a855f7',
        backgroundColor: '#a855f7',
        borderWidth: 2,
        tension: 0.35,
        pointRadius: 4,
        yAxisID: 'y1',
      },
    ],
  };

  // Chart 4: Sport Breakdown
  const sportChartData: ChartData<'bar'> = {
    labels: sportBreakdown.map((s) => s.sport),
    datasets: [
      {
        label: '累计训练次数',
        data: sportBreakdown.map((s) => s.count),
        backgroundColor: 'rgba(96, 165, 250, 0.78)',
        borderRadius: 6,
      },
    ],
  };

  const sportOptions: ChartOptions<'bar'> = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: tooltipStyle,
    },
    scales: {
      x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#7a8f85' } },
      y: { grid: { display: false }, ticks: { color: '#cbd5e1' } },
    },
  };

  return (
    <div className="space-y-8">
      {/* Top Automated Insights */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          <h2 className="text-lg font-semibold text-slate-100">自动发现的身体规律</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="lab-card rounded-2xl p-4">
            <div className="text-xs text-slate-400">最佳睡眠甜蜜区间</div>
            <div className="font-mono-num mt-2 text-2xl font-bold text-emerald-400">
              {bestSleepBucket ? bestSleepBucket.label : '--'}
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              该区间平均 Recovery 达{' '}
              <span className="font-mono-num text-slate-200">{bestSleepBucket?.avgRecovery ?? '--'}%</span>，
              HRV <span className="font-mono-num text-slate-200">{bestSleepBucket?.avgHrv ?? '--'} ms</span>
            </p>
          </div>

          <div className="lab-card rounded-2xl p-4">
            <div className="text-xs text-slate-400">一周巅峰恢复日</div>
            <div className="font-mono-num mt-2 text-2xl font-bold text-sky-400">
              {bestWeekday?.day ?? '--'}
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              平均 Recovery{' '}
              <span className="font-mono-num text-slate-200">{bestWeekday?.avgRecovery ?? '--'}%</span> ·
              平均睡眠 <span className="font-mono-num text-slate-200">{bestWeekday?.avgSleep ?? '--'}h</span>
            </p>
          </div>

          <div className="lab-card rounded-2xl p-4">
            <div className="flex items-center gap-1 text-xs text-slate-400">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" /> 头号正向习惯
            </div>
            <div className="mt-2 truncate text-lg font-bold text-emerald-300">
              {topPositiveHabit ? topPositiveHabit.question : '导入 Journal 后解锁'}
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              {topPositiveHabit
                ? `Recovery 平均提升 +${topPositiveHabit.recDelta}% · HRV +${topPositiveHabit.hrvDelta} ms`
                : '上传 journal_entries.csv 即可量化生活习惯影响'}
            </p>
          </div>

          <div className="lab-card rounded-2xl p-4">
            <div className="flex items-center gap-1 text-xs text-slate-400">
              <TrendingDown className="h-3.5 w-3.5 text-rose-400" /> 最大恢复杀手
            </div>
            <div className="mt-2 truncate text-lg font-bold text-rose-400">
              {topNegativeHabit ? topNegativeHabit.question : '导入 Journal 后解锁'}
            </div>
            <p className="mt-1.5 text-xs text-slate-400">
              {topNegativeHabit
                ? `Recovery 平均下降 ${topNegativeHabit.recDelta}% · HRV ${topNegativeHabit.hrvDelta} ms`
                : '上传 journal_entries.csv 自动识别负面因子'}
            </p>
          </div>
        </div>
      </section>

      {/* 2x2 Deep Dive Charts */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="lab-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-100">睡眠时长分桶 vs 恢复表现</h3>
          <p className="mt-0.5 text-xs text-slate-400">观察不同睡眠时长下 Recovery 与 HRV 的边际收益</p>
          <div className="mt-4 h-64">
            <Chart type="bar" data={sleepChartData} options={dualAxisOptions('Recovery %', 'HRV ms')} />
          </div>
        </div>

        <div className="lab-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-100">前日负荷 (Strain) 对次日恢复的影响</h3>
          <p className="mt-0.5 text-xs text-slate-400">评估你的身体耐受阈值与超量恢复能力</p>
          <div className="mt-4 h-64">
            <Chart type="bar" data={strainChartData} options={dualAxisOptions('次日 Recovery %', '次日 HRV ms')} />
          </div>
        </div>

        <div className="lab-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-100">周内节律规律（周一至周日）</h3>
          <p className="mt-0.5 text-xs text-slate-400">发现工作日与周末的睡眠债及恢复差异</p>
          <div className="mt-4 h-64">
            <Chart type="bar" data={weekdayChartData} options={dualAxisOptions('Recovery %', '睡眠小时')} />
          </div>
        </div>

        <div className="lab-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-100">训练项目结构分布</h3>
          <p className="mt-0.5 text-xs text-slate-400">各运动类型累计频次统计</p>
          <div className="mt-4 h-64">
            {sportBreakdown.length > 0 ? (
              <Bar data={sportChartData} options={sportOptions} />
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                暂无运动记录（可导入 workouts.csv）
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Journal Habit Impact Breakdown */}
      {journalImpacts.length > 0 && (
        <section className="lab-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-slate-100">Journal 生活习惯对恢复的量化影响</h3>
          <p className="mt-0.5 text-xs text-slate-400">
            对比记录「是」与「否」的次日 Recovery 与 HRV 均值差异
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {journalImpacts.map((item) => {
              const positive = item.recDelta >= 0;
              const barW = Math.min(100, Math.abs(item.recDelta) * 4.5);
              return (
                <div
                  key={item.question}
                  className="rounded-xl border border-white/5 bg-black/25 p-3.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-100">{item.question}</span>
                    <span className="font-mono-num text-[11px] text-slate-500">
                      样本 {item.yesDays} 天
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/5">
                      <div
                        style={{ width: `${barW}%` }}
                        className={`h-full rounded-full ${positive ? 'bg-emerald-400' : 'bg-rose-400'}`}
                      />
                    </div>
                    <span
                      className={`font-mono-num w-24 text-right text-xs font-semibold ${
                        positive ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {positive ? '+' : ''}
                      {item.recDelta}% Rec
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
