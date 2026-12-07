import { DEFAULT_ALLERGIES } from './allergens';

export type UserProfile = {
  allergies: string[];
  medicines: string[];
};

const DB_NAME = 'lumen';
const STORE = 'profile';

function emptyProfile(): UserProfile {
  return { allergies: [...DEFAULT_ALLERGIES], medicines: [] };
}

function fromLocalStorage(): UserProfile {
  try {
    const raw = localStorage.getItem('lumen.allergies');
    const allergies = raw ? (JSON.parse(raw) as unknown) : null;
    return {
      allergies: Array.isArray(allergies) && allergies.every((item) => typeof item === 'string') ? allergies : [...DEFAULT_ALLERGIES],
      medicines: [],
    };
  } catch {
    return emptyProfile();
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readStored(): Promise<UserProfile | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get('main');
    request.onsuccess = () => {
      const value = request.result as UserProfile | undefined;
      resolve(value && Array.isArray(value.allergies) && Array.isArray(value.medicines) ? value : null);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function loadProfile(): Promise<UserProfile> {
  if (typeof indexedDB === 'undefined') return fromLocalStorage();
  try {
    const stored = await readStored();
    if (stored) return stored;
    const seeded = fromLocalStorage();
    await saveProfile(seeded);
    return seeded;
  } catch {
    return fromLocalStorage();
  }
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(profile, 'main');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
