const DANGER = new Set(['expired', 'soon', 'allergen', 'taking', 'same-ingredient']);

/** Full disclaimer on the first launch, and again when a danger alert fired. */
export function wantsFullDisclaimer(heardBefore: boolean, alertIds: readonly string[]): boolean {
  if (!heardBefore) return true;
  return alertIds.some((id) => DANGER.has(id));
}

/** Screen readers speak the live region. Web Speech stays off so the two do not talk at once. */
export function livePoliteness(screenReader: boolean): 'assertive' | 'polite' {
  return screenReader ? 'assertive' : 'polite';
}
