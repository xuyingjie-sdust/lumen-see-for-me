import catalog from '../data/otc-ingredients.json';
import { findAllergens } from './allergens';
import { fuzzyNormalizedMatch, normalizeToken } from './fuzzy';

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

// Normalised once at load: matching used to re-normalise 1.7k names for every OCR token.
const NEEDLES = ENTRIES.map((entry) => ({
  entry,
  names: namesOf(entry).map((name): Needle => {
    const needle = normalizeToken(name);
    return { name, needle, probes: probesOf(needle) };
  }),
}));

type Grams = { byLength: Map<string, string[]>; byEdge: Map<string, string[]> };

function add(map: Map<string, string[]> | Map<number, string[]>, key: never, token: string): void {
  const list = (map as Map<unknown, string[]>).get(key);
  if (list) list.push(token);
  else (map as Map<unknown, string[]>).set(key, [token]);
}

function grams(compact: string): Grams {
  const found = new Set<string>();
  const runs = compact.match(/[一-龥]{2,12}/g) ?? [];
  for (const run of runs) {
    const max = Math.min(12, run.length);
    for (let size = 2; size <= max; size += 1) {
      for (let i = 0; i + size <= run.length; i += 1) found.add(run.slice(i, i + size));
    }
  }
  for (const word of compact.match(/[a-z]{4,24}/g) ?? []) found.add(word);
  const byLength = new Map<string, string[]>();
  const byEdge = new Map<string, string[]>();
  for (const token of found) {
    // A pure Latin token can never be within two edits of a pure Chinese name, so lengths are keyed by script.
    add(byLength, `${/^[a-z]/.test(token) ? 'l' : 'c'}${token.length}` as never, token);
    add(byEdge, `${token.length}<${token[0]}` as never, token);
    if (token[token.length - 1] !== token[0]) add(byEdge, `${token.length}>${token[token.length - 1]}` as never, token);
  }
  return { byLength, byEdge };
}

type Needle = { name: string; needle: string; probes: { edge: string[]; full: string[] }[] };

function probesOf(needle: string): Needle['probes'] {
  const first = needle[0];
  const last = needle[needle.length - 1];
  const latin = /^[a-z]+$/.test(needle);
  const cjk = /^[一-龥]+$/.test(needle);
  const probes: Needle['probes'] = [];
  for (let size = needle.length - 1; size <= needle.length + 1; size += 1) {
    if (size < 8 && needle.length < 8) {
      // Below 8 characters at most one edit is allowed, so the first or the last character survives.
      probes.push({ edge: [`${size}<${first}`, `${size}>${last}`], full: [] });
    } else {
      // A pure Latin token is never within two edits of a pure Chinese name.
      probes.push({ edge: [], full: [...(cjk ? [] : [`l${size}`]), ...(latin ? [] : [`c${size}`])] });
    }
  }
  return probes;
}

function fuzzyHit({ byLength, byEdge }: Grams, item: Needle): boolean {
  for (const probe of item.probes) {
    for (const key of probe.edge) {
      const tokens = byEdge.get(key);
      if (tokens && tokens.some((token) => fuzzyNormalizedMatch(token, item.needle))) return true;
    }
    for (const key of probe.full) {
      const tokens = byLength.get(key);
      if (tokens && tokens.some((token) => fuzzyNormalizedMatch(token, item.needle))) return true;
    }
  }
  return false;
}

const CACHE = new Map<string, IngredientHit[]>();

export function matchIngredients(text: string): IngredientHit[] {
  const cached = CACHE.get(text);
  if (cached) return cached.map((hit) => ({ ...hit }));
  const compact = normalizeToken(text);
  const index = grams(compact);
  const hits: IngredientHit[] = [];
  const seen = new Set<string>();
  for (const { entry, names } of NEEDLES) {
    let via = '';
    for (const item of names) {
      if (compact.includes(item.needle) || fuzzyHit(index, item)) {
        via = item.name;
        break;
      }
    }
    if (!via || seen.has(entry.zh)) continue;
    seen.add(entry.zh);
    hits.push({ zh: entry.zh, en: entry.en, via });
  }
  if (CACHE.size >= 16) CACHE.delete(CACHE.keys().next().value as string);
  CACHE.set(text, hits.map((hit) => ({ ...hit })));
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
