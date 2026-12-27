import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  TrendingUp,
  HeartPulse,
  Moon,
  Flame,
} from 'lucide-react';
import type { DailyRecord, MonthlySummary, WorkoutRecord } from '../types/whoop';
import { formatHoursToHm } from '../lib/analytics';

interface ExecutiveSummaryProps {
  daily: DailyRecord[];
  workouts: WorkoutRecord[];
  visibleMonths: MonthlySummary[];
}

export const ExecutiveSummaryCard: React.FC<ExecutiveSummaryProps> = ({
  daily,
  workouts,
  visibleMonths,
}) => {
  const summary = useMemo(() => {
    const first = visibleMonths[0];
    const last = visibleMonths[visibleMonths.length - 1];
    if (!first || !last) return null;

    const validRecs = daily.map((d) => d.recovery).filter((v): v is number => v !== null);
    const greenDays = validRecs.filter((v) => v >= 67).length;
    const yellowDays = validRecs.filter((v) => v >= 34 && v < 67).length;
    const redDays = validRecs.filter((v) => v < 34).length;
    const totalRec = Math.max(1, validRecs.length);

    const greenPct = Math.round((greenDays / totalRec) * 1000) / 10;
    const yellowPct = Math.round((yellowDays / totalRec) * 1000) / 10;
    const redPct = Math.max(0, Math.round((100 - greenPct - yellowPct) * 10) / 10);

    const hrvDiff =
      first.avgHrv != null && last.avgHrv != null
        ? Math.round((last.avgHrv - first.avgHrv) * 10) / 10
        : null;
    const rhrDiff =
      first.avgRhr != null && last.avgRhr != null
        ? Math.round((last.avgRhr - first.avgRhr) * 10) / 10
        : null;
    const recDiff =
      first.avgRecovery != null && last.avgRecovery != null
        ? Math.round((last.avgRecovery - first.avgRecovery) * 10) / 10
        : null;

    const avgSleep =
      visibleMonths.reduce((a, m) => a + (m.avgSleepHours ?? 0), 0) /
      Math.max(1, visibleMonths.length);
    const avgDeep =
      visibleMonths.reduce((a, m) => a + (m.avgDeepHours ?? 0), 0) /
      Math.max(1, visibleMonths.length);
    const avgRem =
      visibleMonths.reduce((a, m) => a + (m.avgRemHours ?? 0), 0) /
      Math.max(1, visibleMonths.length);
    const restorativePct =
      avgSleep > 0 ? Math.round(((avgDeep + avgRem) / avgSleep) * 100) : 0;

    const avgStrain =
      Math.round(
        (visibleMonths.reduce((a, m) => a + (m.avgStrain ?? 0), 0) /
          Math.max(1, visibleMonths.length)) *
          10
      ) / 10;
    const avgWorkoutsPerMonth = Math.round(
      visibleMonths.reduce((a, m) => a + m.workoutCount, 0) /
        Math.max(1, visibleMonths.length)
    );

    // Overall trend badge
    let badge = { text: '状态稳步向好', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    if ((hrvDiff ?? 0) > 10 && (rhrDiff ?? 0) < -3) {
      badge = { text: '心肺与恢复力显著进阶', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' };
    } else if ((hrvDiff ?? 0) < -8 || (recDiff ?? 0) < -8) {
      badge = { text: '近期恢复承压 · 建议减量休整', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    }

    return {
      first,
      last,
      hrvDiff,
      rhrDiff,
      recDiff,
      greenPct,
      yellowPct,
      redPct,
      avgSleep,
      avgDeep,
      avgRem,
      restorativePct,
      avgStrain,
      avgWorkoutsPerMonth,
      totalWorkouts: workouts.length,
      badge,
    };
  }, [daily, workouts, visibleMonths]);

  if (!summary) return null;

  return (
    <div className="lab-card rounded-2xl border border-emerald-500/15 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/5">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-slate-100">阶段身体数据综合总结</h3>
          <span className="font-mono-num text-[11px] text-slate-500">
            ({summary.first.month} → {summary.last.month})
          </span>
        </div>
        <span className={`rounded-full border px-3 py-0.5 text-xs font-medium ${summary.badge.cls}`}>
          {summary.badge.text}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 1. Cardiovascular & ANS */}
        <div className="rounded-xl border border-white/5 bg-black/25 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <HeartPulse className="h-3.5 w-3.5" /> 心肺与自主神经恢复力
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            期间月均 HRV 从 <strong className="font-mono-num text-slate-100">{summary.first.avgHrv ?? '--'} ms</strong> 变化至{' '}
            <strong className="font-mono-num text-slate-100">{summary.last.avgHrv ?? '--'} ms</strong>
            {summary.hrvDiff !== null && (
              <span className={summary.hrvDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                （{summary.hrvDiff >= 0 ? '+' : ''}{summary.hrvDiff} ms）
              </span>
            )}
            ，静息心率从 <strong className="font-mono-num text-slate-100">{summary.first.avgRhr ?? '--'}</strong> 变化至{' '}
            <strong className="font-mono-num text-slate-100">{summary.last.avgRhr ?? '--'} bpm</strong>
            {summary.rhrDiff !== null && (
              <span className={summary.rhrDiff <= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                （{summary.rhrDiff > 0 ? '+' : ''}{summary.rhrDiff} bpm）
              </span>
            )}
            。{(summary.hrvDiff ?? 0) >= 0 && (summary.rhrDiff ?? 0) <= 0
              ? 'HRV 上升叠加静息心率下降，是有氧耐力增强与身体抗压能力提升的黄金信号。'
              : '建议结合近期睡眠与训练负荷，观察是否存在过度训练或熬夜导致的交感神经紧张。'}
          </p>
        </div>

        {/* 2. Recovery Stability */}
        <div className="rounded-xl border border-white/5 bg-black/25 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
            <TrendingUp className="h-3.5 w-3.5" /> Recovery 恢复区间分布
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            全周期恢复天数中，
            <strong className="font-mono-num text-emerald-400">绿区占 {summary.greenPct}%</strong>、
            <strong className="font-mono-num text-amber-300">黄区占 {summary.yellowPct}%</strong>、
            <strong className="font-mono-num text-rose-400">红区占 {summary.redPct}%</strong>。
            最新月均 Recovery 为 <strong className="font-mono-num text-slate-100">{summary.last.avgRecovery ?? '--'}%</strong>。
            {summary.greenPct >= 40
              ? '高恢复绿区占比较高，说明作息与训练恢复节奏整体健康。'
              : '绿区占比仍有提升空间，通常优先延长 30–45 分钟主睡眠最能直接拉高 Recovery。'}
          </p>
        </div>

        {/* 3. Sleep Architecture */}
        <div className="rounded-xl border border-white/5 bg-black/25 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-300">
            <Moon className="h-3.5 w-3.5" /> 睡眠时长与修复质量
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            区间平均实际主睡眠 <strong className="font-mono-num text-slate-100">{formatHoursToHm(summary.avgSleep)}</strong>，其中
            深睡约 <strong className="font-mono-num text-purple-300">{formatHoursToHm(summary.avgDeep)}</strong>、
            REM 约 <strong className="font-mono-num text-sky-300">{formatHoursToHm(summary.avgRem)}</strong>，
            两者合计（修复性睡眠）占比 <strong className="font-mono-num text-slate-100">{summary.restorativePct}%</strong>。
            {summary.avgSleep < 6.5
              ? '当前总睡眠偏短（建议逐步向 7 小时靠拢），但若修复性睡眠占比 ≥ 40% 说明睡眠密度较高。'
              : '睡眠时长与深度结构表现良好，有助于维持高 HRV 与肌肉组织修复。'}
          </p>
        </div>

        {/* 4. Training Load */}
        <div className="rounded-xl border border-white/5 bg-black/25 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <Flame className="h-3.5 w-3.5" /> 训练负荷与运动自律度
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            区间日均 Strain 为 <strong className="font-mono-num text-slate-100">{summary.avgStrain}</strong>（满分 21），
            累计记录 <strong className="font-mono-num text-slate-100">{summary.totalWorkouts}</strong> 次训练，
            月均 <strong className="font-mono-num text-sky-300">{summary.avgWorkoutsPerMonth} 次/月</strong>。
            {summary.avgStrain >= 10
              ? '属于高活跃/高训练量人群，建议在红/黄区日适度安排主动恢复以防疲劳堆积。'
              : '日常负荷处于温和可控区间，在绿区日可放心安排高强度力量或间歇训练冲击体能上限。'}
          </p>
        </div>
      </div>
    </div>
  );
};

const METRIC_ITEMS = [
  {
    name: 'HRV（心率变异性）',
    unit: 'ms',
    direction: '越高通常越好',
    dirColor: 'text-emerald-400',
    desc: '连续两次心跳之间时间间隔的微小波动，反映副交感神经（放松/修复系统）的活跃度。个人基线差异很大（30–120+ ms 均常见），重点看自己的长期上升趋势。',
  },
  {
    name: '静息心率（RHR）',
    unit: 'bpm',
    direction: '越低通常越好',
    dirColor: 'text-emerald-400',
    desc: '深度睡眠状态下每分钟最低平稳心率。心肺功能越强，心脏每次泵血效率越高，静息心率就越低；若突然飙升 +4 bpm 以上，往往提示熬夜、饮酒、生病或过度疲劳。',
  },
  {
    name: 'Recovery（恢复度）',
    unit: '0–100%',
    direction: '越高越适合高强度训练',
    dirColor: 'text-emerald-400',
    desc: 'WHOOP 每天清晨综合 HRV、静息心率、睡眠表现与呼吸率算出的身体电量：绿区 (67–100%) 状态巅峰适合冲强度；黄区 (34–66%) 适合常规训练；红区 (0–33%) 建议减量或休息。',
  },
  {
    name: '实际睡眠（Actual Sleep）',
    unit: '小时',
    direction: '成人通常建议 7–8.5h',
    dirColor: 'text-sky-400',
    desc: '扣除床上清醒时间后的真实睡着时长（不含白天小睡）。它是拉动次日 Recovery 与 HRV 最直接、最可控的杠杆。',
  },
  {
    name: '深睡（Deep / SWS）与 REM',
    unit: '小时',
    direction: '两者合计占总睡眠 40–50% 为佳',
    dirColor: 'text-purple-400',
    desc: '深睡主要负责肌肉修复、生长激素分泌与免疫恢复；REM（快速眼动期）主要负责大脑记忆巩固、情绪调节与神经修复。这两段合称“修复性睡眠”。',
  },
  {
    name: 'Day Strain（日负荷）',
    unit: '0–21',
    direction: '需与当日 Recovery 匹配',
    dirColor: 'text-amber-400',
    desc: '衡量全天心血管承受的总压力（对数刻度，越往后越难提升）：0–9 轻松恢复、10–13 中等活跃、14–17 高强度训练、18–21 极限消耗。',
  },
  {
    name: '呼吸率 / 血氧 / 皮肤温度',
    unit: 'rpm / % / °C',
    direction: '保持在个人基线稳定为佳',
    dirColor: 'text-teal-400',
    desc: '三大健康预警哨兵：呼吸率通常 12–18 次/分、血氧 95–100%。如果呼吸率突然升高或皮肤温度异常偏高，往往比体感更早 1–2 天预警感冒、发炎或过度疲劳。',
  },
  {
    name: '睡眠效率 & 睡眠表现',
    unit: '%',
    direction: '≥ 85% 表现优秀',
    dirColor: 'text-sky-400',
    desc: '睡眠效率 = 实际睡着时间 ÷ 在床总时间（反映入睡快慢与夜醒频率）；睡眠表现 = 实际睡眠 ÷ 当日身体所需睡眠时长（含睡眠债与训练消耗）。',
  },
];

export const MetricsGlossaryCard: React.FC = () => {
  const [expanded, setExpanded] = useState(true);

  return (
    <section className="lab-card rounded-2xl p-5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between text-left"
      >
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-400" />
          <div>
            <h3 className="text-sm font-semibold text-slate-100">WHOOP 核心指标含义速查手册</h3>
            <p className="text-xs text-slate-400">
              点击展开或收起，快速理解每项生理指标的意义、理想方向与参考标准
            </p>
          </div>
        </div>
        <span className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-400">
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {expanded && (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {METRIC_ITEMS.map((item) => (
            <div
              key={item.name}
              className="rounded-xl border border-white/5 bg-black/25 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  {item.name}{' '}
                  <span className="font-mono-num font-normal text-slate-500">({item.unit})</span>
                </span>
                <span className={`text-[11px] font-medium ${item.dirColor}`}>
                  {item.direction}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.desc}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
