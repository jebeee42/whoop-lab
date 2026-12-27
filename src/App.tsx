import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Upload, LogIn, LogOut, Swords, Cloud, ExternalLink } from 'lucide-react';
import './lib/chartSetup';
import type { LabTab, PkSnapshotDoc, WhoopDataset } from './types/whoop';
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
  listPublicPkSnapshots,
  listUserPkSnapshots,
  loadUserLabProfile,
  saveUserLabProfile,
} from './lib/firestoreStore';
import { normalizeWhoopApiResponse } from './lib/whoopParser';
import { HistoryTab } from './components/HistoryTab';
import { DailyReportTab } from './components/DailyReportTab';
import { DeepDiveTab } from './components/DeepDiveTab';
import { PkArenaTab } from './components/PkArenaTab';
import { ImportModal } from './components/ImportModal';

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
  const [authBanner, setAuthBanner] = useState<{
    message: string;
    showExternalLink?: boolean;
  } | null>(null);

  // Load public PK snapshots on mount
  useEffect(() => {
    listPublicPkSnapshots()
      .then((pub) => setSnapshots(pub))
      .catch((err) => console.warn('Public snapshots unavailable:', err));
  }, []);

  // Track Firebase Auth & hydrate private LabProfile + user PK snapshots only when authenticated
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (!u) {
        setCloudSynced(false);
        return;
      }
      try {
        const [profile, userSnaps, pubSnaps] = await Promise.all([
          loadUserLabProfile(u.uid),
          listUserPkSnapshots(u.uid),
          listPublicPkSnapshots(),
        ]);
        if (profile && profile.daily.length > 0) {
          setDataset(profile);
          setCloudSynced(true);
        }
        const mergedMap = new Map<string, PkSnapshotDoc>();
        for (const s of [...userSnaps, ...pubSnaps]) {
          if (s.id) mergedMap.set(s.id, s);
        }
        setSnapshots(Array.from(mergedMap.values()));
      } catch (err) {
        console.error('Failed to load cloud data:', err);
      }
    });
    return () => unsub();
  }, []);

  // Handle WHOOP OAuth callback hash token (#whoop_token=...)
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.includes('whoop_token=')) return;
    const params = new URLSearchParams(hash.slice(1));
    const token = params.get('whoop_token');
    window.history.replaceState(null, '', window.location.pathname);
    if (!token) return;

    fetch('/api/whoop/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: token }),
    })
      .then((r) => r.json())
      .then(async (data) => {
        if (data.error) return;
        const normalized = normalizeWhoopApiResponse(data);
        if (normalized.daily.length > 0) {
          const next: WhoopDataset = {
            ...dataset,
            dataSource: 'whoop_api',
            updatedAt: new Date().toISOString(),
            daily: normalized.daily,
            workouts: normalized.workouts,
          };
          setDataset(next);
          if (auth.currentUser) {
            await saveUserLabProfile(auth.currentUser.uid, next);
            setCloudSynced(true);
          }
        }
      })
      .catch(console.error);
  }, []);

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
              <div className="font-mono-num text-[11px] text-slate-400">
                {formatUpdatedAt(dataset.updatedAt, dataset.timezone)}
              </div>

              <div className="flex flex-wrap items-center gap-2">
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

          {/* Auth warning / iframe fallback banner */}
          {authBanner && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <span>{authBanner.message}</span>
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
      />
    </div>
  );
}

export default App;
