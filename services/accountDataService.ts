import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  where,
  writeBatch,
  type Query,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, trackFirestoreOps } from './firebase';
import { deleteAllSessions, resetTracking } from './storageService';
import { clearSkillsLocalCache } from './skillsService';
import { clearProjectsLocalCache } from './projectService';
import { clearAllAccountScopedStorage } from '../utils/scopedStorage';

export interface AccountDeletionProgress {
  stage: string;
  deletedDocs: number;
}

const DELETE_BATCH_LIMIT = 400;

async function deleteQueryInBatches(
  colQuery: Query<DocumentData>,
  pathForErrors: string,
  onChunk?: (count: number) => void
): Promise<number> {
  let totalDeleted = 0;
  while (true) {
    try {
      const snap = await getDocs(colQuery);
      trackFirestoreOps('read', Math.max(1, snap.docs.length));
      if (snap.empty) break;

      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
      trackFirestoreOps('delete', snap.docs.length);
      totalDeleted += snap.docs.length;
      onChunk?.(snap.docs.length);

      if (snap.docs.length < DELETE_BATCH_LIMIT) break;
    } catch (err) {
      trackFirestoreOps('error', 1);
      handleFirestoreError(err, OperationType.DELETE, pathForErrors);
    }
  }
  return totalDeleted;
}

/**
 * Deletes all user-owned data across Firestore subcollections, top-level owned collections
 * (sharedArtifacts & publicTemplates), the user profile document, and browser localStorage caches.
 * Intentionally skips immutable anti-abuse receipt/quota buckets (`dailyQuotas` and `forkedTemplates`).
 */
export async function deleteAllUserAccountData(
  onProgress?: (progress: AccountDeletionProgress) => void
): Promise<{ deletedDocs: number }> {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sign in before deleting account data.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address before deleting synced account data.');
  }

  const uid = currentUser.uid;
  let deletedDocs = 0;
  const report = (stage: string, added = 0) => {
    deletedDocs += added;
    onProgress?.({ stage, deletedDocs });
  };

  // 1. Delete all conversation sessions and nested messages
  report('Deleting conversations...');
  await deleteAllSessions();

  // 2. Delete user-owned subcollections (bounded queries with owner filter)
  const ownedSubcollections: Array<{ name: string; label: string }> = [
    { name: 'memories', label: 'Deleting memories...' },
    { name: 'projects', label: 'Deleting projects...' },
    { name: 'skills', label: 'Deleting custom skills...' },
    { name: 'artifacts', label: 'Deleting saved private artifacts...' },
    { name: 'artifactVersions', label: 'Deleting artifact history...' },
    { name: 'templates', label: 'Deleting templates...' },
    { name: 'starredTemplates', label: 'Deleting starred receipts...' },
  ];

  for (const sub of ownedSubcollections) {
    report(sub.label);
    const subPath = `users/${uid}/${sub.name}`;
    const q = query(
      collection(db, 'users', uid, sub.name),
      where('userId', '==', uid),
      limit(DELETE_BATCH_LIMIT)
    );
    await deleteQueryInBatches(q, subPath, (count) => report(sub.label, count));
  }

  // 3. Delete top-level public templates owned by user
  report('Deleting published public templates...');
  await deleteQueryInBatches(
    query(
      collection(db, 'publicTemplates'),
      where('ownerId', '==', uid),
      limit(DELETE_BATCH_LIMIT)
    ),
    'publicTemplates',
    (count) => report('Deleting published public templates...', count)
  );

  // 4. Delete top-level shared artifact snapshots owned by user
  report('Deleting shared artifact links...');
  await deleteQueryInBatches(
    query(
      collection(db, 'sharedArtifacts'),
      where('ownerId', '==', uid),
      limit(DELETE_BATCH_LIMIT)
    ),
    'sharedArtifacts',
    (count) => report('Deleting shared artifact links...', count)
  );

  // 5. Delete the user profile document itself
  report('Deleting user profile...');
  const userPath = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
    trackFirestoreOps('delete', 1);
    report('Deleting user profile...', 1);
  } catch (err) {
    trackFirestoreOps('error', 1);
    handleFirestoreError(err, OperationType.DELETE, userPath);
  }

  // 6. Clear all local caches for this account
  report('Clearing local browser storage...');
  resetTracking();
  if (typeof window !== 'undefined') {
    clearAllAccountScopedStorage(window.localStorage, uid);
    clearSkillsLocalCache(uid);
    clearProjectsLocalCache(uid);
  }

  return { deletedDocs };
}
