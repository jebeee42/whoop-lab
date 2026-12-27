import React, { useMemo, useState } from 'react';
import { Radar } from 'react-chartjs-2';
import type { ChartData, ChartOptions } from 'chart.js';
import { Swords, Trophy, Save, Trash2, Upload } from 'lucide-react';
import type { DailyRecord, PkSnapshotDoc, WorkoutRecord } from '../types/whoop';
import {
  computeCombatScore,
  computeMonthlySummaries,
  computePeriodStats,
  formatHoursToHm,
} from '../lib/analytics';
import { parseWhoopFiles } from '../lib/whoopParser';

interface PkArenaTabProps {
  daily: DailyRecord[];
  workouts: WorkoutRecord[];
  labName: string;
  labEmoji: string;
  currentUid: string | null;
  snapshots: PkSnapshotDoc[];
  onSaveSnapshot: (snap: Omit<PkSnapshotDoc, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
}

interface FighterProfile {
  key: string;
  name: string;
  emoji: string;
  periodLabel: string;
  avgHrv: number;
  avgRhr: number;
  avgRecovery: number;
  avgSleepHours: number;
  avgDeepHours: number;
  avgRemHours: number;
  avgStrain: number;
  workoutsPerMonth: number;
  greenPct: number;
}

export const PkArenaTab: React.FC<PkArenaTabProps> = ({
  daily,
  workouts,
  labName,
  labEmoji,
  currentUid,
  snapshots,
  onSaveSnapshot,
  onDeleteSnapshot,
}) => {
  const { chartMonths } = useMemo(
    () => computeMonthlySummaries(daily, workouts),
    [daily, workouts]
  );

  const [customOpponent, setCustomOpponent] = useState<FighterProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [savePublic, setSavePublic] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Built-in period fighters from user's own dataset
  const builtInFighters = useMemo<FighterProfile[]>(() => {
    const list: FighterProfile[] = [];
    if (daily.length === 0) return list;

    const last30 = computePeriodStats(daily.slice(-30), workouts);
    list.push({
      key: 'recent_30d',
      name: '近期状态 (近30天)',
      emoji: labEmoji || '⚡',
      periodLabel: `${daily[Math.max(0, daily.length - 30)].date} ~ ${daily[daily.length - 1].date}`,
      ...last30,
    });

    const first90 = computePeriodStats(daily.slice(0, Math.min(90, daily.length)), workouts);
    list.push({
      key: 'first_90d',
      name: '初始阶段 (前90天)',
      emoji: '🌱',
      periodLabel: `${daily[0].date} ~ ${daily[Math.min(89, daily.length - 1)].date}`,
      ...first90,
    });

    const allStats = computePeriodStats(daily, workouts);
    list.push({
      key: 'all_time',
      name: '全量历史均值',
      emoji: '📊',
      periodLabel: `${daily[0].date} ~ ${daily[daily.length - 1].date}`,
      ...allStats,
    });

    if (chartMonths.length > 0) {
      const bestM = [...chartMonths].sort(
        (a, b) => (b.avgRecovery ?? 0) + (b.avgHrv ?? 0) * 0.5 - ((a.avgRecovery ?? 0) + (a.avgHrv ?? 0) * 0.5)
      )[0];
      const bestDays = daily.filter((d) => d.date.startsWith(bestM.month));
      const bestStats = computePeriodStats(bestDays, workouts);
      list.push({
        key: `best_${bestM.month}`,
        name: `历史巅峰月 (${bestM.month})`,
        emoji: '🏆',
        periodLabel: bestM.month,
        ...bestStats,
      });
    }

    return list;
  }, [daily, workouts, chartMonths, labEmoji]);

  const allFighters = useMemo<FighterProfile[]>(() => {
    const savedFighters: FighterProfile[] = snapshots.map((s) => ({
      key: `snap_${s.id}`,
      name: s.displayName,
      emoji: s.emoji,
      periodLabel: s.periodLabel,
      avgHrv: s.avgHrv,
      avgRhr: s.avgRhr,
      avgRecovery: s.avgRecovery,
      avgSleepHours: s.avgSleepHours,
      avgDeepHours: s.avgDeepHours,
      avgRemHours: s.avgRemHours,
      avgStrain: s.avgStrain,
      workoutsPerMonth: s.workoutsPerMonth,
      greenPct: s.greenPct,
    }));
    const list = [...builtInFighters, ...savedFighters];
    if (customOpponent) list.push(customOpponent);
    return list;
  }, [builtInFighters, snapshots, customOpponent]);

  const [leftKey, setLeftKey] = useState<string>('recent_30d');
  const [rightKey, setRightKey] = useState<string>('first_90d');

  const leftFighter = allFighters.find((f) => f.key === leftKey) || allFighters[0];
  const rightFighter =
    allFighters.find((f) => f.key === rightKey) || allFighters[1] || allFighters[0];

  const leftScore = useMemo(
    () => (leftFighter ? computeCombatScore(leftFighter) : { total: 0, radar: [0, 0, 0, 0, 0, 0] }),
    [leftFighter]
  );
  const rightScore = useMemo(
    () => (rightFighter ? computeCombatScore(rightFighter) : { total: 0, radar: [0, 0, 0, 0, 0, 0] }),
    [rightFighter]
  );

  const radarData: ChartData<'radar'> = {
    labels: ['HRV 恢复力', '静息心率', 'Recovery', '实际睡眠', '深睡/REM', '训练负荷'],
    datasets: [
      {
        label: leftFighter?.name || '选手 A',
        data: leftScore.radar,
        borderColor: '#34d399',
        backgroundColor: 'rgba(52, 211, 153, 0.22)',
        borderWidth: 2,
        pointBackgroundColor: '#34d399',
      },
      {
        label: rightFighter?.name || '选手 B',
        data: rightScore.radar,
        borderColor: '#f59e0b',
        backgroundColor: 'rgba(245, 158, 11, 0.18)',
        borderWidth: 2,
        pointBackgroundColor: '#f59e0b',
      },
    ],
  };

  const radarOptions: ChartOptions<'radar'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'bottom',
        labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, padding: 16 },
      },
    },
    scales: {
      r: {
        min: 0,
        max: 100,
        grid: { color: 'rgba(255,255,255,0.08)' },
        angleLines: { color: 'rgba(255,255,255,0.08)' },
        pointLabels: { color: '#cbd5e1', font: { size: 11 } },
        ticks: { display: false },
      },
    },
  };

  const handleUploadOpponent = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const parsed = await parseWhoopFiles(files);
    if (parsed.daily.length === 0) return;
    const stats = computePeriodStats(parsed.daily.slice(-90), parsed.workouts);
    const fighter: FighterProfile = {
      key: 'uploaded_friend',
      name: `好友挑战者 (${files[0].name.replace(/\.(zip|csv)$/i, '').slice(0, 16)})`,
      emoji: '🥊',
      periodLabel: `${parsed.daily[Math.max(0, parsed.daily.length - 90)].date} ~ ${parsed.daily[parsed.daily.length - 1].date}`,
      ...stats,
    };
    setCustomOpponent(fighter);
    setRightKey('uploaded_friend');
  };

  const handleSaveCurrentSnapshot = async () => {
    if (!leftFighter) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      await onSaveSnapshot({
        displayName: `${labName.slice(0, 20)} · ${leftFighter.name}`.slice(0, 58),
        emoji: labEmoji || '⚡',
        periodLabel: leftFighter.periodLabel.slice(0, 62),
        isPublic: savePublic,
        avgHrv: leftFighter.avgHrv,
        avgRhr: leftFighter.avgRhr,
        avgRecovery: leftFighter.avgRecovery,
        avgSleepHours: leftFighter.avgSleepHours,
        avgDeepHours: leftFighter.avgDeepHours,
        avgRemHours: leftFighter.avgRemHours,
        avgStrain: leftFighter.avgStrain,
        workoutsPerMonth: leftFighter.workoutsPerMonth,
        greenPct: leftFighter.greenPct,
      });
      setSaveFeedback('已保存当前阶段战力卡至云端！');
    } catch (err) {
      setSaveFeedback(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  if (!leftFighter || !rightFighter) {
    return (
      <div className="lab-card rounded-2xl p-10 text-center text-sm text-slate-400">
        数据不足，导入 WHOOP 数据后即可开启 PK 竞技场。
      </div>
    );
  }

  const compareRows: {
    label: string;
    leftVal: string;
    rightVal: string;
    winner: 'left' | 'right' | 'tie';
  }[] = [
    {
      label: 'HRV 均值',
      leftVal: `${leftFighter.avgHrv.toFixed(1)} ms`,
      rightVal: `${rightFighter.avgHrv.toFixed(1)} ms`,
      winner: leftFighter.avgHrv > rightFighter.avgHrv ? 'left' : leftFighter.avgHrv < rightFighter.avgHrv ? 'right' : 'tie',
    },
    {
      label: '静息心率 (越低越优)',
      leftVal: `${leftFighter.avgRhr.toFixed(1)} bpm`,
      rightVal: `${rightFighter.avgRhr.toFixed(1)} bpm`,
      winner: leftFighter.avgRhr < rightFighter.avgRhr ? 'left' : leftFighter.avgRhr > rightFighter.avgRhr ? 'right' : 'tie',
    },
    {
      label: 'Recovery 均值',
      leftVal: `${leftFighter.avgRecovery.toFixed(1)}%`,
      rightVal: `${rightFighter.avgRecovery.toFixed(1)}%`,
      winner: leftFighter.avgRecovery > rightFighter.avgRecovery ? 'left' : leftFighter.avgRecovery < rightFighter.avgRecovery ? 'right' : 'tie',
    },
    {
      label: '绿区天数占比',
      leftVal: `${leftFighter.greenPct.toFixed(1)}%`,
      rightVal: `${rightFighter.greenPct.toFixed(1)}%`,
      winner: leftFighter.greenPct > rightFighter.greenPct ? 'left' : leftFighter.greenPct < rightFighter.greenPct ? 'right' : 'tie',
    },
    {
      label: '实际主睡眠',
      leftVal: formatHoursToHm(leftFighter.avgSleepHours),
      rightVal: formatHoursToHm(rightFighter.avgSleepHours),
      winner: leftFighter.avgSleepHours > rightFighter.avgSleepHours ? 'left' : leftFighter.avgSleepHours < rightFighter.avgSleepHours ? 'right' : 'tie',
    },
    {
      label: '深睡 + REM',
      leftVal: formatHoursToHm(leftFighter.avgDeepHours + leftFighter.avgRemHours),
      rightVal: formatHoursToHm(rightFighter.avgDeepHours + rightFighter.avgRemHours),
      winner:
        leftFighter.avgDeepHours + leftFighter.avgRemHours >
        rightFighter.avgDeepHours + rightFighter.avgRemHours
          ? 'left'
          : leftFighter.avgDeepHours + leftFighter.avgRemHours <
            rightFighter.avgDeepHours + rightFighter.avgRemHours
          ? 'right'
          : 'tie',
    },
    {
      label: '日均 Strain',
      leftVal: leftFighter.avgStrain.toFixed(1),
      rightVal: rightFighter.avgStrain.toFixed(1),
      winner: leftFighter.avgStrain > rightFighter.avgStrain ? 'left' : leftFighter.avgStrain < rightFighter.avgStrain ? 'right' : 'tie',
    },
    {
      label: '月均训练频次',
      leftVal: `${leftFighter.workoutsPerMonth.toFixed(1)} 次/月`,
      rightVal: `${rightFighter.workoutsPerMonth.toFixed(1)} 次/月`,
      winner: leftFighter.workoutsPerMonth > rightFighter.workoutsPerMonth ? 'left' : leftFighter.workoutsPerMonth < rightFighter.workoutsPerMonth ? 'right' : 'tie',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Selector Bar */}
      <div className="lab-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-emerald-400">
              己方视角 (绿方)
            </label>
            <select
              value={leftFighter.key}
              onChange={(e) => setLeftKey(e.target.value)}
              className="w-full rounded-xl border border-emerald-500/30 bg-[#0b1410] px-3 py-2 text-xs text-slate-100 outline-none"
            >
              {allFighters.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.emoji} {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-amber-400">
            <Swords className="h-4 w-4" />
          </div>

          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-[11px] uppercase tracking-wider text-amber-400">
              对手 / 对比阶段 (橙方)
            </label>
            <select
              value={rightFighter.key}
              onChange={(e) => setRightKey(e.target.value)}
              className="w-full rounded-xl border border-amber-500/30 bg-[#0b1410] px-3 py-2 text-xs text-slate-100 outline-none"
            >
              {allFighters.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.emoji} {f.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-amber-400/40 hover:bg-amber-500/10">
          <Upload className="h-3.5 w-3.5 text-amber-400" />
          上传好友 CSV/ZIP 对战
          <input
            type="file"
            accept=".csv,.zip"
            multiple
            className="hidden"
            onChange={handleUploadOpponent}
          />
        </label>
      </div>

      {/* Main Arena: Radar + Head-to-Head Table */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lab-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">六维身体战力雷达</h3>
              <div className="flex items-center gap-2 font-mono-num text-xs">
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-300">
                  {leftScore.total} 分
                </span>
                <span className="text-slate-500">vs</span>
                <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-bold text-amber-300">
                  {rightScore.total} 分
                </span>
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {leftScore.total > rightScore.total
                ? `🎉 ${leftFighter.name} 综合战力领先 +${leftScore.total - rightScore.total} 分`
                : leftScore.total < rightScore.total
                ? `🔥 ${rightFighter.name} 综合战力领先 +${rightScore.total - leftScore.total} 分`
                : '⚖️ 双方综合战力势均力敌'}
            </p>
          </div>

          <div className="my-4 h-72">
            <Radar data={radarData} options={radarOptions} />
          </div>

          {/* Save Snapshot Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-4">
            <label className="flex items-center gap-2 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={savePublic}
                onChange={(e) => setSavePublic(e.target.checked)}
                className="rounded border-white/20 bg-black/40 accent-emerald-400"
              />
              公开为可挑战战力卡
            </label>
            <button
              type="button"
              onClick={handleSaveCurrentSnapshot}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/30 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? '保存中...' : '保存绿方战力卡'}
            </button>
          </div>
          {saveFeedback && <p className="mt-2 text-xs text-emerald-400">{saveFeedback}</p>}
        </div>

        {/* Head-to-Head Metric Table */}
        <div className="lab-card rounded-2xl p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">核心指标逐项对决</h3>
            <span className="flex items-center gap-1 text-xs text-slate-400">
              <Trophy className="h-3.5 w-3.5 text-amber-400" /> 胜出项高亮
            </span>
          </div>

          <div className="divide-y divide-white/5">
            {compareRows.map((row) => (
              <div
                key={row.label}
                className="grid grid-cols-12 items-center py-3 text-xs"
              >
                <div
                  className={`col-span-4 font-mono-num font-semibold ${
                    row.winner === 'left' ? 'text-emerald-400' : 'text-slate-300'
                  }`}
                >
                  {row.leftVal} {row.winner === 'left' && '★'}
                </div>
                <div className="col-span-4 text-center text-slate-400">{row.label}</div>
                <div
                  className={`col-span-4 text-right font-mono-num font-semibold ${
                    row.winner === 'right' ? 'text-amber-400' : 'text-slate-300'
                  }`}
                >
                  {row.winner === 'right' && '★ '} {row.rightVal}
                </div>
              </div>
            ))}
          </div>

          {/* Saved Cloud Snapshots */}
          {snapshots.length > 0 && (
            <div className="mt-6 border-t border-white/5 pt-4">
              <h4 className="mb-2 text-xs font-medium text-slate-400">已保存的战力卡 ({snapshots.length})</h4>
              <div className="flex flex-wrap gap-2">
                {snapshots.map((s) => (
                  <div
                    key={s.id}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setRightKey(`snap_${s.id}`)}
                      className="text-slate-200 hover:text-emerald-300"
                    >
                      {s.emoji} {s.displayName}
                    </button>
                    {currentUid && s.ownerId === currentUid && s.id && (
                      <button
                        type="button"
                        onClick={() => onDeleteSnapshot(s.id!)}
                        className="text-slate-500 hover:text-rose-400"
                        title="删除战力卡"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
