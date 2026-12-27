import React, { useEffect, useState } from 'react';
import { X, Upload, RefreshCw, Settings, CheckCircle2, FileArchive, Copy, ExternalLink } from 'lucide-react';
import type { WhoopDataset } from '../types/whoop';
import { normalizeWhoopApiResponse, parseWhoopFiles } from '../lib/whoopParser';
import { generateDemoDataset } from '../lib/demoData';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  dataset: WhoopDataset;
  onApplyDataset: (next: WhoopDataset, persistToCloud: boolean) => Promise<void>;
  isSignedIn: boolean;
}

type ModalTab = 'csv' | 'api' | 'settings';

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  dataset,
  onApplyDataset,
  isSignedIn,
}) => {
  const [tab, setTab] = useState<ModalTab>('csv');
  const [dragOver, setDragOver] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveToCloud, setSaveToCloud] = useState(true);

  // WHOOP API status
  const [apiStatus, setApiStatus] = useState<{
    configured: boolean;
    redirectUri: string;
  } | null>(null);
  const [manualToken, setManualToken] = useState('');
  const [syncingApi, setSyncingApi] = useState(false);

  // Settings form
  const [labName, setLabName] = useState(dataset.labName);
  const [labEmoji, setLabEmoji] = useState(dataset.labEmoji);
  const [timezone, setTimezone] = useState(dataset.timezone);

  useEffect(() => {
    setLabName(dataset.labName);
    setLabEmoji(dataset.labEmoji);
    setTimezone(dataset.timezone);
  }, [dataset]);

  useEffect(() => {
    if (!open) return;
    fetch('/api/whoop/status')
      .then((r) => r.json())
      .then((d) => setApiStatus(d))
      .catch(() => setApiStatus(null));
  }, [open]);

  if (!open) return null;

  const handleFiles = async (files: FileList | File[]) => {
    setParsing(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const parsed = await parseWhoopFiles(files);
      if (parsed.daily.length === 0) {
        setErrorMsg(
          '未能识别到有效的 WHOOP 周期数据。请确认上传的是 WHOOP 导出的 .zip 压缩包或 physiological_cycles.csv 文件。'
        );
        return;
      }
      const next: WhoopDataset = {
        ...dataset,
        dataSource: 'csv',
        updatedAt: new Date().toISOString(),
        daily: parsed.daily,
        workouts: parsed.workouts,
        journal: parsed.journal,
      };
      await onApplyDataset(next, saveToCloud);
      setStatusMsg(
        `成功导入 ${parsed.daily.length} 天周期数据、${parsed.workouts.length} 条训练记录、${parsed.journal.length} 条 Journal 记录（文件：${parsed.matchedFiles.join(', ')}）`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '解析文件失败');
    } finally {
      setParsing(false);
    }
  };

  const handleStartWhoopOAuth = async () => {
    setErrorMsg(null);
    try {
      const res = await fetch('/api/whoop/auth-url');
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || '无法发起 WHOOP 授权');
        return;
      }
      window.location.href = data.url;
    } catch {
      setErrorMsg('网络异常，无法连接同步接口');
    }
  };

  const handleManualTokenSync = async () => {
    if (!manualToken.trim()) return;
    setSyncingApi(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/whoop/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: manualToken.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'WHOOP API 拉取失败');
        return;
      }
      const normalized = normalizeWhoopApiResponse(data);
      if (normalized.daily.length === 0) {
        setErrorMsg('API 返回为空，请检查 Token 权限（需包含 read:cycles, read:recovery, read:sleep）。');
        return;
      }
      const next: WhoopDataset = {
        ...dataset,
        dataSource: 'whoop_api',
        updatedAt: new Date().toISOString(),
        daily: normalized.daily,
        workouts: normalized.workouts,
        journal: dataset.journal,
      };
      await onApplyDataset(next, saveToCloud);
      setStatusMsg(`已通过 WHOOP API 同步 ${normalized.daily.length} 天最新数据与 ${normalized.workouts.length} 条训练！`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '同步失败');
    } finally {
      setSyncingApi(false);
    }
  };

  const handleSaveSettings = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const next: WhoopDataset = {
      ...dataset,
      labName: labName.trim() || '我的 · Whoop 身体数据实验室',
      labEmoji: labEmoji.trim() || '⚡',
      timezone: timezone.trim() || 'UTC+08:00',
      updatedAt: new Date().toISOString(),
    };
    await onApplyDataset(next, saveToCloud);
    setStatusMsg('实验室配置已更新！');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="lab-card relative w-full max-w-2xl overflow-hidden rounded-2xl border border-emerald-500/20">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-100">数据导入与实验室设置</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="flex border-b border-white/10 px-6 text-xs">
          <button
            type="button"
            onClick={() => { setTab('csv'); setErrorMsg(null); setStatusMsg(null); }}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-3 font-medium transition ${
              tab === 'csv'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Upload className="h-3.5 w-3.5" /> CSV / ZIP 导入
          </button>
          <button
            type="button"
            onClick={() => { setTab('api'); setErrorMsg(null); setStatusMsg(null); }}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-3 font-medium transition ${
              tab === 'api'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" /> WHOOP API 自动同步
          </button>
          <button
            type="button"
            onClick={() => { setTab('settings'); setErrorMsg(null); setStatusMsg(null); }}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-3 font-medium transition ${
              tab === 'settings'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> 实验室设置
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[72vh] overflow-y-auto p-6">
          {tab === 'csv' && (
            <div className="space-y-5">
              <div
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
                  dragOver
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : 'border-white/15 bg-black/25 hover:border-emerald-400/40'
                }`}
              >
                <FileArchive className="h-10 w-10 text-emerald-400" />
                <p className="mt-3 text-sm font-medium text-slate-100">
                  拖拽 WHOOP 官方导出压缩包 (.zip) 或 CSV 文件到这里
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  自动识别 physiological_cycles.csv · sleeps.csv · workouts.csv · journal_entries.csv
                </p>
                <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300">
                  {parsing ? '正在解析数据...' : '选择文件上传'}
                  <input
                    type="file"
                    accept=".zip,.csv"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) handleFiles(e.target.files);
                    }}
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={saveToCloud}
                  onChange={(e) => setSaveToCloud(e.target.checked)}
                  className="accent-emerald-400"
                />
                导入后自动同步保存至我的云端账号（{isSignedIn ? '已登录，自动保存' : '保存时将引导 Google 登录'}）
              </label>

              <div className="rounded-xl border border-white/5 bg-black/25 p-4 text-xs leading-relaxed text-slate-400">
                <div className="mb-1.5 font-semibold text-slate-200">如何导出你的 WHOOP 全量数据？</div>
                1. 打开手机 WHOOP App → 右下角 <span className="text-slate-200">More</span> →{' '}
                <span className="text-slate-200">App Settings</span> →{' '}
                <span className="text-slate-200">Data Export</span>。<br />
                2. 点击 <span className="text-slate-200">Create Export</span>，几分钟后邮箱会收到官方 ZIP 下载链接。<br />
                3. 直接把下载好的 <span className="font-mono-num text-emerald-300">.zip</span> 压缩包拖入上方即可（无需解压）。
              </div>
            </div>
          )}

          {tab === 'api' && (
            <div className="space-y-5 text-xs">
              <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-100">WHOOP Developer OAuth2 接口状态</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-medium ${
                      apiStatus?.configured
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {apiStatus?.configured ? '已配置密钥 · 可一键授权' : '预留就绪 · 待配置 Client ID'}
                  </span>
                </div>

                {apiStatus?.redirectUri && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-black/40 px-3 py-2 font-mono-num text-[11px] text-slate-300">
                    <span className="truncate">Callback URL: {apiStatus.redirectUri}</span>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(apiStatus.redirectUri)}
                      className="shrink-0 text-emerald-400 hover:text-emerald-300"
                      title="复制回调地址"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleStartWhoopOAuth}
                    disabled={!apiStatus?.configured}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> 连接 WHOOP 账号自动同步
                  </button>
                </div>

                {!apiStatus?.configured && (
                  <p className="mt-3 leading-relaxed text-slate-400">
                    如需开启一键 OAuth 自动同步：前往{' '}
                    <a
                      href="https://developer-dashboard.whoop.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 underline"
                    >
                      WHOOP Developer Portal
                    </a>{' '}
                    创建应用并填入上方 Callback URL，再将 <code className="text-slate-200">WHOOP_CLIENT_ID</code> 与{' '}
                    <code className="text-slate-200">WHOOP_CLIENT_SECRET</code> 配置到服务环境变量即可生效。
                  </p>
                )}
              </div>

              {/* Direct Bearer Token Sync */}
              <div className="rounded-xl border border-white/10 bg-black/25 p-4">
                <div className="font-semibold text-slate-100">开发者快捷同步（使用 Access Token）</div>
                <p className="mt-1 text-slate-400">
                  如果你已有 WHOOP API OAuth Access Token，可直接粘贴并拉取最近 300 条周期与睡眠记录：
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="password"
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="粘贴 WHOOP Bearer Access Token..."
                    className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400/50"
                  />
                  <button
                    type="button"
                    onClick={handleManualTokenSync}
                    disabled={syncingApi || !manualToken.trim()}
                    className="rounded-xl bg-emerald-500/20 px-4 py-2 font-medium text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                  >
                    {syncingApi ? '拉取中...' : '立即拉取'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block text-slate-300">实验室名称</label>
                <input
                  type="text"
                  maxLength={80}
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/35 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-slate-300">图标 Emoji</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={labEmoji}
                    onChange={(e) => setLabEmoji(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/35 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400/50"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-slate-300">显示时区</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/35 px-3.5 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400/50"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onApplyDataset(generateDemoDataset(), false);
                    setStatusMsg('已恢复为 22 个月示例数据集（仅本地预览）');
                  }}
                  className="rounded-xl border border-white/10 px-3.5 py-2 text-slate-400 hover:border-white/25 hover:text-slate-200"
                >
                  恢复示例数据
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="rounded-xl bg-emerald-400 px-5 py-2 font-semibold text-slate-950 hover:bg-emerald-300"
                >
                  保存设置
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
