import { useEffect, useMemo, useState } from 'react';
import CardIcon from './cards/CardIcon';
import { loadMdiPaths, loadedMdiPaths, searchMdiIcons } from './cards/mdiIcons';

interface Props {
  value: string;
  onChange: (icon: string) => void;
  placeholder?: string;
}

const MAX_SUGGESTIONS = 40;

/** Icon field with a live preview and MDI suggestions; Lucide names can still be typed. */
export default function IconPicker({ value, onChange, placeholder = 'mdi:lightbulb' }: Props) {
  const [focused, setFocused] = useState(false);
  const [paths, setPaths] = useState(loadedMdiPaths);

  useEffect(() => {
    if (paths) return;
    let alive = true;
    loadMdiPaths()
      .then(p => { if (alive) setPaths(p); })
      .catch(() => { /* offline: plain text field */ });
    return () => { alive = false; };
  }, [paths]);

  const query = value.trim();
  const suggestions = useMemo(
    () => (paths && query.length >= 2 ? searchMdiIcons(paths, query, MAX_SUGGESTIONS) : []),
    [paths, query],
  );

  return (
    <div className="icon-picker">
      <div className="icon-picker-input">
        <span className="icon-picker-preview" aria-hidden="true">
          {query && <CardIcon name={query} size={18} strokeWidth={2} />}
        </span>
        <input
          value={value}
          onChange={e => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {focused && suggestions.length > 0 && (
        <div className="icon-picker-grid" role="listbox" aria-label="Icon suggestions">
          {suggestions.map(name => (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={name === query}
              className={`icon-picker-option${name === query ? ' selected' : ''}`}
              title={name}
              // mousedown + preventDefault keeps focus in the input so the grid stays open.
              onMouseDown={e => { e.preventDefault(); onChange(name); }}
            >
              <CardIcon name={name} size={20} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
