# ⚡ WHOOP Performance Lab · 身体数据实验室

一个深绿黑科技风的 **WHOOP 个人身体数据分析网站**，支持官方导出的 `.zip` / `.csv` 数据包一键拖拽解析，同时预留 **WHOOP Developer API (OAuth2)** 自动同步接口。

## 核心模块

1. **历史全量分析 (按月均值)**
   - 4 大核心指标变化总览卡片（HRV、静息心率、Recovery、实际睡眠，展示首月 → 末月趋势、变化幅度与历史极值）
   - 支持「月均值 / 月环比变化」与「全部月份 / 近 12 个月 / 近 6 个月」动态切换
   - 4 大月度交互图表：HRV 与静息心率双轴趋势、Recovery 绿/黄/红区占比叠加折线、主睡眠与深睡/REM 堆叠图、日均 Strain 与月运动次数
2. **每日分析报告 (每日迭代)**
   - Recovery 环形仪表盘 + 自动中文状态诊断与训练负荷建议
   - 当日指标 vs 近 30 日滚动基线对比、近 14 日 HRV & Recovery 波动、睡眠结构拆解与当日训练记录
3. **数据深挖 · 身体变化规律**
   - 自动发现最佳睡眠甜蜜区间、周内巅峰日、正向/负向生活习惯
   - 睡眠分桶 vs 恢复表现、前日 Strain 对次日恢复影响、周一至周日节律、训练项目分布及 Journal 习惯量化分析
4. **⚔️ PK 竞技场**
   - 六维身体战力雷达图 + 8 项核心指标逐项对决
   - 支持不同时间段自我 PK、上传好友 WHOOP CSV/ZIP 临时对战，以及保存/挑战云端战力卡

## 数据导入方式

- **方式一：WHOOP 官方数据导出（推荐）**
  1. 在 WHOOP App 中进入 `More → App Settings → Data Export → Create Export`
  2. 将收到的 `.zip` 压缩包（或 `physiological_cycles.csv`、`sleeps.csv`、`workouts.csv`、`journal_entries.csv`）直接拖入网页「导入 WHOOP 数据」弹窗即可。
- **方式二：WHOOP Developer API 自动同步**
  - 在 [WHOOP Developer Portal](https://developer-dashboard.whoop.com/) 创建应用，配置回调地址 `https://<你的域名>/api/whoop/callback`，并在服务环境变量中设置 `WHOOP_CLIENT_ID` 和 `WHOOP_CLIENT_SECRET` 即可开启一键 OAuth2 同步。

## 本地运行

```bash
bun install
bun run build
bun run start
```
