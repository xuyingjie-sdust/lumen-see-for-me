import catalog from '../data/otc-ingredients.json';
import { findAllergens } from './allergens';
import { fuzzyNameMatch, normalizeToken } from './fuzzy';

export type OtcEntry = {
  zh: string;
  en: string;
  inn: string[];
  brands: string[];
};

const ENTRIES = catalog as OtcEntry[];
const BY_ZH = new Map(ENTRIES.map((entry) => [entry.zh, entry]));

export type IngredientHit = { zh: string; en: string; via: string };

function namesOf(entry: OtcEntry): string[] {
  return [entry.zh, entry.en, ...entry.inn, ...entry.brands].filter((name) => name.length >= 2);
}

function grams(text: string): string[] {
  const compact = normalizeToken(text);
  const found = new Set<string>();
  const runs = compact.match(/[一-龥]{2,12}/g) ?? [];
  for (const run of runs) {
    const max = Math.min(12, run.length);
    for (let size = 2; size <= max; size += 1) {
      for (let i = 0; i + size <= run.length; i += 1) found.add(run.slice(i, i + size));
    }
  }
  for (const word of compact.match(/[a-z]{4,24}/g) ?? []) found.add(word);
  return [...found];
}

export function matchIngredients(text: string): IngredientHit[] {
  const compact = normalizeToken(text);
  const tokens = grams(text);
  const hits: IngredientHit[] = [];
  const seen = new Set<string>();
  for (const entry of ENTRIES) {
    let via = '';
    for (const name of namesOf(entry)) {
      const needle = normalizeToken(name);
      if (compact.includes(needle) || tokens.some((token) => fuzzyNameMatch(token, needle))) {
        via = name;
        break;
      }
    }
    if (!via || seen.has(entry.zh)) continue;
    seen.add(entry.zh);
    hits.push({ zh: entry.zh, en: entry.en, via });
  }
  return hits;
}

function addKeys(keys: Set<string>, entry: OtcEntry): void {
  for (const name of [entry.zh, entry.en, ...entry.inn]) {
    const key = normalizeToken(name);
    if (key.length >= 2) keys.add(key);
  }
}

export function ingredientKeys(text: string): Set<string> {
  const keys = new Set<string>();
  for (const hit of matchIngredients(text)) {
    const entry = BY_ZH.get(hit.zh);
    if (entry) addKeys(keys, entry);
  }
  return keys;
}

function sharesKeys(entry: OtcEntry, keys: Set<string>): boolean {
  for (const name of [entry.zh, entry.en, ...entry.inn]) {
    if (keys.has(normalizeToken(name))) return true;
  }
  return false;
}

export function sharedIngredients(left: string, right: string): IngredientHit[] {
  const rightKeys = ingredientKeys(right);
  const hits: IngredientHit[] = [];
  const seen = new Set<string>();
  for (const hit of matchIngredients(left)) {
    const entry = BY_ZH.get(hit.zh);
    if (!entry || seen.has(hit.zh) || !sharesKeys(entry, rightKeys)) continue;
    seen.add(hit.zh);
    hits.push(hit);
  }
  return hits;
}

export function overlapWithMedicines(text: string, medicines: string[]): IngredientHit[] {
  const profileKeys = new Set<string>();
  for (const medicine of medicines) {
    for (const key of ingredientKeys(medicine)) profileKeys.add(key);
  }
  if (!profileKeys.size) return [];
  const hits: IngredientHit[] = [];
  const seen = new Set<string>();
  for (const hit of matchIngredients(medicines.join('\n'))) {
    const entry = BY_ZH.get(hit.zh);
    if (!entry || seen.has(hit.zh) || !sharesKeys(entry, ingredientKeys(text))) continue;
    seen.add(hit.zh);
    hits.push(hit);
  }
  return hits;
}

export function allergenIdsFromIngredients(text: string): string[] {
  const blob = matchIngredients(text)
    .map((hit) => `${hit.zh} ${hit.en}`)
    .join(' ');
  return findAllergens(blob).map((hit) => hit.id);
}
