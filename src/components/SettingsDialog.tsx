import { useEffect, useRef, useState } from 'react';
import { ALLERGENS } from '../lib/allergens';
import type { EndpointSettings } from '../lib/remote';
import { t, type Lang } from '../i18n';

type Props = {
  open: boolean;
  lang: Lang;
  allergies: string[];
  medicines: string[];
  vibrate: boolean;
  screenReader: boolean;
  memoryMode: 'auto' | 'low' | 'full';
  endpoint: EndpointSettings;
  onClose: () => void;
  onAllergies: (ids: string[]) => void;
  onMedicines: (names: string[]) => void;
  onVibrate: (value: boolean) => void;
  onScreenReader: (value: boolean) => void;
  onMemoryMode: (value: 'auto' | 'low' | 'full') => void;
  onEndpoint: (value: EndpointSettings) => void;
};

export function SettingsDialog({
  open,
  lang,
  allergies,
  medicines,
  vibrate,
  screenReader,
  memoryMode,
  endpoint,
  onClose,
  onAllergies,
  onMedicines,
  onVibrate,
  onScreenReader,
  onMemoryMode,
  onEndpoint,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby="settings-title" onClose={onClose}>
      <h2 id="settings-title">{t(lang, 'settings')}</h2>
      <fieldset>
        <legend>{t(lang, 'allergies')}</legend>
        {ALLERGENS.map((item) => {
          const checked = allergies.includes(item.id);
          return (
            <label className="check" key={item.id}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => {
                  onAllergies(checked ? allergies.filter((id) => id !== item.id) : [...allergies, item.id]);
                }}
              />
              <span>
                {item.zh} / {item.en}
              </span>
            </label>
          );
        })}
      </fieldset>
      <fieldset>
        <legend>{t(lang, 'medicines')}</legend>
        <label className="stack">
          {t(lang, 'medicines')}
          <input value={draft} onChange={(event) => setDraft(event.target.value)} />
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const name = draft.trim();
            if (!name || medicines.includes(name)) return;
            onMedicines([...medicines, name]);
            setDraft('');
          }}
        >
          {t(lang, 'add')}
        </button>
        {medicines.map((name) => (
          <button key={name} type="button" className="btn" onClick={() => onMedicines(medicines.filter((item) => item !== name))}>
            {name}
          </button>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={vibrate} onChange={(event) => onVibrate(event.target.checked)} />
        <span>{t(lang, 'vibrate')}</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={screenReader} onChange={(event) => onScreenReader(event.target.checked)} />
        <span>{t(lang, 'screenReader')}</span>
      </label>
      <fieldset>
        <legend>{t(lang, 'memory')}</legend>
        {(['auto', 'low', 'full'] as const).map((mode) => (
          <button key={mode} type="button" className="btn" aria-pressed={memoryMode === mode} onClick={() => onMemoryMode(mode)}>
            {mode === 'auto' ? '自动' : mode === 'low' ? '省内存' : '完整'}
          </button>
        ))}
      </fieldset>
      <h3>{t(lang, 'endpointTitle')}</h3>
      <label className="stack">
        {t(lang, 'baseUrl')}
        <input
          type="url"
          autoComplete="off"
          placeholder="http://localhost:11434/v1"
          value={endpoint.baseUrl}
          onChange={(event) => onEndpoint({ ...endpoint, baseUrl: event.target.value })}
        />
      </label>
      <label className="stack">
        {t(lang, 'model')}
        <input
          type="text"
          autoComplete="off"
          placeholder="gpt-4o-mini"
          value={endpoint.model}
          onChange={(event) => onEndpoint({ ...endpoint, model: event.target.value })}
        />
      </label>
      <label className="stack">
        {t(lang, 'apiKey')}
        <input
          type="password"
          autoComplete="off"
          value={endpoint.apiKey}
          onChange={(event) => onEndpoint({ ...endpoint, apiKey: event.target.value })}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={endpoint.allowText}
          onChange={(event) => onEndpoint({ ...endpoint, allowText: event.target.checked })}
        />
        <span>{t(lang, 'allowText')}</span>
      </label>
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() => onEndpoint({ baseUrl: '', model: '', apiKey: '', allowText: false })}
        >
          {t(lang, 'clearKey')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {t(lang, 'close')}
        </button>
      </div>
    </dialog>
  );
}
