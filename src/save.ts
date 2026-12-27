import type { SaveData } from './types';

const DB_NAME = 'melody-island-save';
const STORE_NAME = 'profiles';
const SAVE_KEY = 'main-save';
const FALLBACK_KEY = 'melody-island-save-v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Database open failed'));
  });
}

export async function loadSave(): Promise<SaveData | null> {
  try {
    const db = await openDatabase();
    const value = await new Promise<SaveData | null>((resolve, reject) => {
      const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(SAVE_KEY);
      request.onsuccess = () => resolve((request.result as SaveData | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('Save read failed'));
    });
    db.close();
    if (value) return value;
  } catch {
    // Use localStorage below when IndexedDB is unavailable.
  }

  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    return raw ? (JSON.parse(raw) as SaveData) : null;
  } catch {
    return null;
  }
}

export async function saveGame(data: SaveData): Promise<void> {
  let saved = false;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(data, SAVE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Save failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('Save aborted'));
    });
    db.close();
    saved = true;
  } catch {
    // Fall back to localStorage on browsers with restricted IndexedDB.
  }

  if (!saved) {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(data));
    } catch {
      // The game remains playable even when storage is disabled.
    }
  }
}