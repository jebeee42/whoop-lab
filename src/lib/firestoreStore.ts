import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { PkSnapshotDoc, WhoopDataset } from '../types/whoop';

export async function loadUserLabProfile(uid: string): Promise<WhoopDataset | null> {
  const path = `labProfiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'labProfiles', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      labName: String(d.labName || '我的 · Whoop 身体数据实验室'),
      labEmoji: String(d.labEmoji || '⚡'),
      timezone: String(d.timezone || 'UTC+08:00'),
      dataSource:
        d.dataSource === 'csv' || d.dataSource === 'whoop_api' ? d.dataSource : 'demo',
      updatedAt: String(d.updatedAt || new Date().toISOString()),
      daily: JSON.parse(String(d.dailyRecordsJson || '[]')),
      workouts: JSON.parse(String(d.workoutsJson || '[]')),
      journal: JSON.parse(String(d.journalJson || '[]')),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveUserLabProfile(uid: string, dataset: WhoopDataset): Promise<void> {
  const path = `labProfiles/${uid}`;
  const sortedDaily = [...dataset.daily].sort((a, b) => a.date.localeCompare(b.date));
  const dateRange =
    sortedDaily.length > 0
      ? `${sortedDaily[0].date} — ${sortedDaily[sortedDaily.length - 1].date}`
      : '无数据';

  // Trim very old workouts/journal if serialized payload approaches document size limits
  let workouts = dataset.workouts;
  let workoutsJson = JSON.stringify(workouts);
  if (workoutsJson.length > 190000) {
    workouts = workouts.slice(-1200);
    workoutsJson = JSON.stringify(workouts);
  }

  let journal = dataset.journal;
  let journalJson = JSON.stringify(journal);
  if (journalJson.length > 95000) {
    journal = journal.slice(-1500);
    journalJson = JSON.stringify(journal);
  }

  let daily = sortedDaily;
  let dailyRecordsJson = JSON.stringify(daily);
  if (dailyRecordsJson.length > 620000) {
    daily = daily.slice(-1500);
    dailyRecordsJson = JSON.stringify(daily);
  }

  const payload = {
    ownerId: uid,
    labName: dataset.labName.slice(0, 80),
    labEmoji: dataset.labEmoji.slice(0, 12),
    timezone: dataset.timezone.slice(0, 40),
    dataSource: dataset.dataSource,
    dateRange: dateRange.slice(0, 64),
    totalDays: daily.length,
    dailyRecordsJson,
    workoutsJson,
    journalJson,
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'labProfiles', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listPublicPkSnapshots(): Promise<PkSnapshotDoc[]> {
  const path = 'pkSnapshots';
  try {
    const q = query(
      collection(db, 'pkSnapshots'),
      where('isPublic', '==', true),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PkSnapshotDoc, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listUserPkSnapshots(uid: string): Promise<PkSnapshotDoc[]> {
  const path = 'pkSnapshots';
  try {
    const q = query(
      collection(db, 'pkSnapshots'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PkSnapshotDoc, 'id'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPkSnapshot(
  snapshot: Omit<PkSnapshotDoc, 'id'>
): Promise<string> {
  const path = 'pkSnapshots';
  try {
    const ref = await addDoc(collection(db, 'pkSnapshots'), snapshot);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deletePkSnapshot(id: string): Promise<void> {
  const path = `pkSnapshots/${id}`;
  try {
    await deleteDoc(doc(db, 'pkSnapshots', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
