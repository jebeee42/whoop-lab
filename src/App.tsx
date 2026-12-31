import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Upload,
  LogIn,
  LogOut,
  Swords,
  Cloud,
  ExternalLink,
  RefreshCw,
  X,
} from 'lucide-react';
import './lib/chartSetup';
import type { LabTab, PkSnapshotDoc, WhoopConnectionDoc, WhoopDataset } from './types/whoop';
import { generateDemoDataset } from './lib/demoData';
import {
  auth,
  getStandaloneUrl,
  isEmbeddedPreview,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  createPkSnapshot,
  deletePkSnapshot,
  deleteWhoopConnection,
  listPublicPkSnapshots,
  listUserPkSnapshots,
  loadUserLabProfile,
  loadWhoopConnection,
  saveUserLabProfile,
  saveWhoopConnection,
} from './lib/firestoreStore';
import { mergeWhoopDatasets, normalizeWhoopApiResponse } from './lib/whoopParser';
import { HistoryTab } from './components/HistoryTab';
import { DailyReportTab } from './components/DailyReportTab';
import { DeepDiveTab } from './components/DeepDiveTab';
import { PkArenaTab } from './components/PkArenaTab';
import { ImportModal } from './components/ImportModal';

interface PendingOAuth {
  error: string | null;
  directToken: string | null;
  refreshToken: string | null;
  code: string | null;
}

function readPendingOAuth(): PendingOAuth | null {
  const searchParams = new URLSearchParams(window.location.search);
  const error = searchParams.get('whoop_error');
  const hash = window.location.hash;
  if (!error && !hash.includes('whoop_token=') && !hash.includes('whoop_code=')) {
    return null;
  }
  const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  return {
    error,
    directToken: hashParams.get('whoop_token'),
    refreshToken: hashParams.get('whoop_refresh'),
    code: hashParams.get('whoop_code'),
  };
}

function toLocalDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function shouldAutoSync(conn: WhoopConnectionDoc): boolean {
  if (!conn.autoSyncEnabled || !conn.refreshToken) return false;
  if (!conn.lastSyncAt) return true;
  const last = new Date(conn.lastSyncAt);
  if (Number.isNaN(last.getTime())) return true;
  const now = new Date();
  if (toLocalDateKey(last) !== toLocalDateKey(now)) return true;
  const intervalMs = Math.max(1, conn.syncIntervalHours || 6) * 3600 * 1000;
  return now.getTime() - last.getTime() >= intervalMs;
}

function formatUpdatedAt(iso: string, tz: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return `最后更新 ${iso}`;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `最后更新 ${yyyy}-${mm}-${dd} ${hh}:${mi} (${tz})`;
}

export function App() {
  const [activeTab, setActiveTab] = useState<LabTab>('history');
  const [dataset, setDataset] = useState<WhoopDataset>(() => generateDemoDataset());
  const [user, setUser] = useState<User | null>(null);
  const [snapshots, setSnapshots] = useState<PkSnapshotDoc[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [whoopConn, setWhoopConn] = useState<WhoopConnectionDoc | null>(null);
  const [silentSyncState, setSilentSyncState] = useState<'idle' | 'syncing' | 'synced' | 'error'>(
    'idle'
  );
  const [silentSyncNote, setSilentSyncNote] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [pendingOAuth, setPendingOAuth] = useState<PendingOAuth | null>(() => readPendingOAuth());
  const [authBanner, setAuthBanner] = useState<{
    message: string;
    showExternalLink?: boolean;
  } | null>(null);

  const syncInFlightRef = useRef(false);
  const autoSyncAttemptedUidRef = useRef<string | null>(null);

  // Clean OAuth query/hash params from address bar right after initial read
  useEffect(() => {
    if (pendingOAuth) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  // Load public PK snapshots on mount
  useEffect(() => {
    listPublicPkSnapshots()
      .then((pub) => setSnapshots(pub))
      .catch((err) => console.warn('Public snapshots unavailable:', err));
  }, []);

  // Track Firebase Auth & hydrate private LabProfile, WhoopConnection, and PK snapshots
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        setWhoopConn(null);
        setCloudSynced(false);
        setSilentSyncState('idle');
        setSilentSyncNote(null);
        autoSyncAttemptedUidRef.current = null;
        setAuthReady(true);
        setProfileLoaded(true);
        return;
      }

      setProfileLoaded(false);
      try {
        const [profileResult, connResult, userSnapsResult, pubSnapsResult] =
          await Promise.allSettled([
            loadUserLabProfile(u.uid),
            loadWhoopConnection(u.uid),
            listUserPkSnapshots(u.uid),
            listPublicPkSnapshots(),
          ]);

        if (profileResult.status === 'fulfilled' && profileResult.value?.daily.length) {
          setDataset(profileResult.value);
          setCloudSynced(true);
        }
        if (connResult.status === 'fulfilled') {
          setWhoopConn(connResult.value);
        }
        const mergedMap = new Map<string, PkSnapshotDoc>();
        const userSnaps = userSnapsResult.status === 'fulfilled' ? userSnapsResult.value : [];
        const pubSnaps = pubSnapsResult.status === 'fulfilled' ? pubSnapsResult.value : [];
        for (const s of [...userSnaps, ...pubSnaps]) {
          if (s.id) mergedMap.set(s.id, s);
        }
        setSnapshots(Array.from(mergedMap.values()));
      } catch (err) {
        console.error('Failed to load cloud data:', err);
      } finally {
        setAuthReady(true);
        setProfileLoaded(true);
      }
    });
    return () => unsub();
  }, []);

  const runSilentRefreshAndSync = async (
    uid: string,
    conn: WhoopConnectionDoc,
    baseDataset: WhoopDataset,
    options?: { forceFull?: boolean; silent?: boolean }
  ) => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setSilentSyncState('syncing');
    setSilentSyncNote('正在静默同步 WHOOP 最新数据...');

    try {
      const refreshRes = await fetch('/api/whoop/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          refreshToken: conn.refreshToken,
          clientId: conn.clientId,
          clientSecret: conn.clientSecret,
        }),
      });
      const refreshData = await refreshRes.json();
      if (!refreshRes.ok || !refreshData.access_token) {
        setSilentSyncState('error');
        setSilentSyncNote(refreshData.reauthRequired ? 'WHOOP 授权已失效' : '自动同步失败');
        if (refreshData.reauthRequired) {
          setAuthBanner({
            message:
              'WHOOP 授权已失效或被撤销，请点击「导入 WHOOP 数据 / API」重新授权以恢复自动同步。',
          });
        } else if (!options?.silent) {
          setAuthBanner({
            message: refreshData.error || 'WHOOP 自动同步失败，请稍后重试。',
          });
        }
        return;
      }

      // CRITICAL: WHOOP rotates refresh tokens on every exchange — persist immediately before syncing
      const rotatedConn = await saveWhoopConnection(uid, {
        clientId: conn.clientId,
        clientSecret: conn.clientSecret,
        refreshToken: refreshData.refresh_token || conn.refreshToken,
        autoSyncEnabled: conn.autoSyncEnabled,
        syncIntervalHours: conn.syncIntervalHours,
        lastSyncAt: conn.lastSyncAt,
      });
      setWhoopConn(rotatedConn);

      // Compute incremental lookback window (last 5 days) unless forceFull or demo data
      let start: string | undefined;
      let maxPages = 15;
      if (
        !options?.forceFull &&
        baseDataset.dataSource !== 'demo' &&
        baseDataset.daily.length > 0
      ) {
        const lastDateStr = baseDataset.daily[baseDataset.daily.length - 1].date;
        const lastMs = Date.parse(`${lastDateStr}T00:00:00Z`);
        if (!Number.isNaN(lastMs)) {
          start = new Date(lastMs - 5 * 86400 * 1000).toISOString();
          maxPages = 3;
        }
      }

      const syncRes = await fetch('/api/whoop/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accessToken: refreshData.access_token,
          start,
          maxPages,
        }),
      });
      const syncData = await syncRes.json();
      if (!syncRes.ok || syncData.error) {
        setSilentSyncState('error');
        setSilentSyncNote('拉取失败');
        if (!options?.silent) {
          setAuthBanner({
            message: `WHOOP 数据拉取失败：${syncData.error || syncRes.status}`,
          });
        }
        return;
      }

      const normalized = normalizeWhoopApiResponse(syncData);
      if (normalized.daily.length > 0) {
        const merged = mergeWhoopDatasets(baseDataset, normalized);
        setDataset(merged);
        await saveUserLabProfile(uid, merged);
        setCloudSynced(true);
      }

      const completedConn = await saveWhoopConnection(uid, {
        clientId: rotatedConn.clientId,
        clientSecret: rotatedConn.clientSecret,
        refreshToken: rotatedConn.refreshToken,
        autoSyncEnabled: rotatedConn.autoSyncEnabled,
        syncIntervalHours: rotatedConn.syncIntervalHours,
        lastSyncAt: new Date().toISOString(),
      });
      setWhoopConn(completedConn);
      setSilentSyncState('synced');
      const note =
        normalized.daily.length > 0
          ? `已自动同步（更新 ${normalized.daily.length} 天）`
          : '已是最新数据';
      setSilentSyncNote(note);

      if (!options?.silent) {
        setAuthBanner({
          message:
            normalized.daily.length > 0
              ? `✅ 已成功${options?.forceFull ? '全量' : '增量'}同步 ${normalized.daily.length} 天周期数据与 ${normalized.workouts.length} 条训练记录！`
              : '✅ 当前数据已是最新，未发现新增周期记录。',
        });
      }
    } catch (err) {
      setSilentSyncState('error');
      setSilentSyncNote('同步异常');
      if (!options?.silent) {
        setAuthBanner({
          message: `WHOOP 自动同步异常：${err instanceof Error ? err.message : '未知错误'}`,
        });
      }
    } finally {
      syncInFlightRef.current = false;
    }
  };

  // Run pending OAuth callback OR silent auto-sync only after auth & profile hydration complete
  useEffect(() => {
    if (!authReady || !profileLoaded) return;

    if (pendingOAuth) {
      if (syncInFlightRef.current) return;
      const currentPending = pendingOAuth;
      setPendingOAuth(null);
      autoSyncAttemptedUidRef.current = user?.uid ?? null;

      if (currentPending.error) {
        setAuthBanner({ message: `WHOOP 授权失败：${currentPending.error}` });
        return;
      }

      (async () => {
        syncInFlightRef.current = true;
        setSilentSyncState('syncing');
        setSilentSyncNote('正在完成 WHOOP 授权与首次同步...');
        try {
          let accessToken = currentPending.directToken || '';
          let refreshToken = currentPending.refreshToken || '';
          const clientId = sessionStorage.getItem('whoop_client_id') || '';
          const clientSecret = sessionStorage.getItem('whoop_client_secret') || '';

          if (!accessToken && currentPending.code) {
            if (!clientId || !clientSecret) {
              setSilentSyncState('error');
              setSilentSyncNote('缺少会话凭证');
              setAuthBanner({
                message:
                  '未找到本次会话的 WHOOP Client ID / Secret，请重新打开「导入 WHOOP 数据 / API」填写后重试。',
              });
              return;
            }
            setAuthBanner({ message: '正在换取 WHOOP 授权 Token...' });
            const exRes = await fetch('/api/whoop/exchange', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: currentPending.code, clientId, clientSecret }),
            });
            const exData = await exRes.json();
            if (!exRes.ok || !exData.access_token) {
              setSilentSyncState('error');
              setSilentSyncNote('Token 换取失败');
              setAuthBanner({ message: exData.error || 'WHOOP Token 换取失败' });
              return;
            }
            accessToken = exData.access_token;
            refreshToken = exData.refresh_token || '';
          }

          if (!accessToken) {
            setSilentSyncState('error');
            setSilentSyncNote('未获取 Token');
            setAuthBanner({ message: '未获取到有效的 WHOOP Access Token。' });
            return;
          }

          setAuthBanner({ message: '正在从 WHOOP API 同步你的最新身体数据...' });
          const syncRes = await fetch('/api/whoop/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accessToken, maxPages: 15 }),
          });
          const syncData = await syncRes.json();
          if (!syncRes.ok || syncData.error) {
            setSilentSyncState('error');
            setSilentSyncNote('首次拉取失败');
            setAuthBanner({ message: `WHOOP 数据拉取失败：${syncData.error || syncRes.status}` });
            return;
          }

          const normalized = normalizeWhoopApiResponse(syncData);
          if (normalized.daily.length === 0) {
            setSilentSyncState('idle');
            setSilentSyncNote(null);
            setAuthBanner({ message: 'WHOOP API 返回数据为空，请确认账号有已评分的周期记录。' });
            return;
          }

          const merged = mergeWhoopDatasets(dataset, normalized);
          setDataset(merged);

          const activeUser = auth.currentUser;
          if (activeUser) {
            await saveUserLabProfile(activeUser.uid, merged);
            setCloudSynced(true);

            if (refreshToken) {
              const savedConn = await saveWhoopConnection(activeUser.uid, {
                clientId,
                clientSecret,
                refreshToken,
                autoSyncEnabled: true,
                syncIntervalHours: 6,
                lastSyncAt: new Date().toISOString(),
              });
              setWhoopConn(savedConn);
              sessionStorage.removeItem('whoop_client_secret');
              setSilentSyncState('synced');
              setSilentSyncNote('打开自动同步已开启');
              setAuthBanner({
                message: `✅ 已同步 ${normalized.daily.length} 天周期数据与 ${normalized.workouts.length} 条训练记录，并已开启「打开网页自动静默更新」！`,
              });
            } else {
              setSilentSyncState('synced');
              setSilentSyncNote('已同步（未含 refresh_token）');
              setAuthBanner({
                message: `✅ 已同步 ${normalized.daily.length} 天周期数据，但 WHOOP 未返回 refresh_token（请确认应用已勾选 offline 权限以开启自动静默更新）。`,
              });
            }
          } else {
            setSilentSyncState('idle');
            setSilentSyncNote(null);
            setAuthBanner({
              message: `✅ 已临时拉取 ${normalized.daily.length} 天 WHOOP 数据。请先完成 Google 登录以保存历史并开启打开网页自动静默更新。`,
            });
          }
        } catch (err) {
          setSilentSyncState('error');
          setSilentSyncNote('授权同步异常');
          setAuthBanner({
            message: `WHOOP 同步异常：${err instanceof Error ? err.message : '未知错误'}`,
          });
        } finally {
          syncInFlightRef.current = false;
        }
      })();
      return;
    }

    if (user && whoopConn && autoSyncAttemptedUidRef.current !== user.uid) {
      autoSyncAttemptedUidRef.current = user.uid;
      if (shouldAutoSync(whoopConn)) {
        void runSilentRefreshAndSync(user.uid, whoopConn, dataset, { silent: true });
      }
    }
  }, [authReady, profileLoaded, pendingOAuth, user, whoopConn, dataset]);

  const ensureSignedIn = async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGoogle();
    if (res.user) {
      setAuthBanner(null);
      return res.user;
    }
    if (res.errorMessage) {
      setAuthBanner({
        message: res.errorMessage,
        showExternalLink: res.needsExternalBrowser || isEmbeddedPreview(),
      });
    }
    return null;
  };

  const handleApplyDataset = async (next: WhoopDataset, persistToCloud: boolean) => {
    setDataset(next);
    if (!persistToCloud) {
      setCloudSynced(false);
      return;
    }
    const authed = await ensureSignedIn();
    if (!authed) return;
    await saveUserLabProfile(authed.uid, next);
    setCloudSynced(true);
  };

  const handleManualRefreshNow = async (forceFull = false) => {
    const authed = user || auth.currentUser;
    if (!authed || !whoopConn) return;
    await runSilentRefreshAndSync(authed.uid, whoopConn, dataset, {
      forceFull,
      silent: false,
    });
  };

  const handleUpdateWhoopConnSettings = async (patch: {
    autoSyncEnabled: boolean;
    syncIntervalHours: number;
  }) => {
    const authed = user || auth.currentUser;
    if (!authed || !whoopConn) return;
    const updated = await saveWhoopConnection(authed.uid, {
      clientId: whoopConn.clientId,
      clientSecret: whoopConn.clientSecret,
      refreshToken: whoopConn.refreshToken,
      autoSyncEnabled: patch.autoSyncEnabled,
      syncIntervalHours: patch.syncIntervalHours,
      lastSyncAt: whoopConn.lastSyncAt,
    });
    setWhoopConn(updated);
    setSilentSyncNote(updated.autoSyncEnabled ? '打开自动同步已开启' : '已暂停自动同步');
  };

  const handleDisconnectWhoop = async () => {
    const authed = user || auth.currentUser;
    if (!authed) return;
    await deleteWhoopConnection(authed.uid);
    setWhoopConn(null);
    setSilentSyncState('idle');
    setSilentSyncNote(null);
    sessionStorage.removeItem('whoop_client_secret');
  };

  const handleSavePkSnapshot = async (
    snap: Omit<PkSnapshotDoc, 'id' | 'ownerId' | 'createdAt'>
  ) => {
    const authed = await ensureSignedIn();
    if (!authed) {
      throw new Error('请先完成 Google 登录以保存战力卡');
    }
    const docData: Omit<PkSnapshotDoc, 'id'> = {
      ...snap,
      ownerId: authed.uid,
      createdAt: new Date().toISOString(),
    };
    const id = await createPkSnapshot(docData);
    setSnapshots((prev) => [{ id, ...docData }, ...prev]);
  };

  const handleDeletePkSnapshot = async (id: string) => {
    await deletePkSnapshot(id);
    setSnapshots((prev) => prev.filter((s) => s.id !== id));
  };

  const tabs: { id: LabTab; label: string; icon?: React.ReactNode }[] = [
    { id: 'daily', label: '每日分析报告 (每日迭代)' },
    { id: 'history', label: '历史全量分析 (按月均值)' },
    { id: 'deepdive', label: '数据深挖 · 身体变化规律' },
    { id: 'pk', label: 'PK 竞技场', icon: <Swords className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="min-h-screen text-slate-100">
      {/* Top Header */}
      <header className="border-b border-white/8 bg-[#07100c]/80 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
                WHOOP PERFORMANCE LAB
              </div>
              <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">
                <span>{dataset.labEmoji}</span>
                <span>{dataset.labName}</span>
                {dataset.dataSource === 'demo' && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                    示例数据
                  </span>
                )}
              </h1>
            </div>

            <div className="flex flex-col items-end gap-2">
              <div className="flex flex-wrap items-center justify-end gap-2">
                {(whoopConn?.autoSyncEnabled || silentSyncState === 'syncing') && (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      silentSyncState === 'error'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    }`}
                  >
                    {silentSyncState === 'syncing' ? (
                      <>
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        <span>静默同步中...</span>
                      </>
                    ) : (
                      <>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            silentSyncState === 'error' ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                        />
                        <span>{silentSyncNote || '打开自动同步已开启'}</span>
                      </>
                    )}
                  </span>
                )}
                <div className="font-mono-num text-[11px] text-slate-400">
                  {formatUpdatedAt(dataset.updatedAt, dataset.timezone)}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {user && whoopConn && (
                  <button
                    type="button"
                    onClick={() => void handleManualRefreshNow(false)}
                    disabled={silentSyncState === 'syncing'}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-400/35 hover:text-emerald-200 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        silentSyncState === 'syncing' ? 'animate-spin text-emerald-400' : ''
                      }`}
                    />
                    立即同步
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  <Upload className="h-3.5 w-3.5" />
                  导入 WHOOP 数据 / API
                </button>

                {user ? (
                  <button
                    type="button"
                    onClick={() => signOutUser()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs text-slate-300 transition hover:border-white/25 hover:text-white"
                    title={user.email || '已登录'}
                  >
                    {cloudSynced && <Cloud className="h-3.5 w-3.5 text-emerald-400" />}
                    <span className="max-w-[110px] truncate">{user.displayName || user.email}</span>
                    <LogOut className="h-3 w-3 text-slate-400" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => ensureSignedIn()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs text-slate-300 transition hover:border-emerald-400/30 hover:text-white"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Google 登录同步
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Auth / Sync status banner */}
          {authBanner && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <span className="flex-1">{authBanner.message}</span>
              <div className="flex items-center gap-2">
                {authBanner.showExternalLink && (
                  <a
                    href={getStandaloneUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 font-semibold text-slate-950 hover:bg-amber-300"
                  >
                    Open in Browser to Sign In <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setAuthBanner(null)}
                  className="rounded-md p-1 text-amber-200/80 transition hover:bg-white/10 hover:text-white"
                  aria-label="关闭提示"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Navigation Tabs */}
          <nav className="-mb-px flex gap-1 overflow-x-auto sm:gap-2">
            {tabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-4 py-3 text-xs font-medium transition sm:text-sm ${
                    active
                      ? 'border-emerald-400 text-emerald-300'
                      : 'border-transparent text-slate-400 hover:border-white/15 hover:text-slate-200'
                  }`}
                >
                  {t.icon}
                  {t.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
        {activeTab === 'history' && (
          <HistoryTab daily={dataset.daily} workouts={dataset.workouts} />
        )}
        {activeTab === 'daily' && (
          <DailyReportTab daily={dataset.daily} workouts={dataset.workouts} />
        )}
        {activeTab === 'deepdive' && (
          <DeepDiveTab
            daily={dataset.daily}
            workouts={dataset.workouts}
            journal={dataset.journal}
          />
        )}
        {activeTab === 'pk' && (
          <PkArenaTab
            daily={dataset.daily}
            workouts={dataset.workouts}
            labName={dataset.labName}
            labEmoji={dataset.labEmoji}
            currentUid={user?.uid ?? null}
            snapshots={snapshots}
            onSaveSnapshot={handleSavePkSnapshot}
            onDeleteSnapshot={handleDeletePkSnapshot}
          />
        )}
      </main>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        dataset={dataset}
        onApplyDataset={handleApplyDataset}
        isSignedIn={Boolean(user)}
        whoopConn={whoopConn}
        silentSyncState={silentSyncState}
        onEnsureSignedIn={ensureSignedIn}
        onManualRefreshNow={handleManualRefreshNow}
        onUpdateWhoopConnSettings={handleUpdateWhoopConnSettings}
        onDisconnectWhoop={handleDisconnectWhoop}
      />
    </div>
  );
}

export default App;
