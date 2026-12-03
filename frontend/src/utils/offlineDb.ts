import {openDB} from 'idb';
import {useEffect, useState} from 'react';
import type {OfflineComplaintDraft} from '../types/civic';

const DB_NAME = 'civicsaathi-offline-db';
const STORE_NAME = 'complaint_drafts';

async function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, {keyPath: 'clientDraftId'});
      }
    },
  });
}

export async function saveOfflineDraft(draft: OfflineComplaintDraft): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, draft);
}

export async function getAllOfflineDrafts(): Promise<OfflineComplaintDraft[]> {
  const db = await getDb();
  const all = (await db.getAll(STORE_NAME)) as OfflineComplaintDraft[];
  return all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function deleteOfflineDraft(clientDraftId: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, clientDraftId);
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
