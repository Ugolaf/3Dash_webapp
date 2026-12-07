import { useEffect, useState } from 'react';
import LucideIcon from './LucideIcon';
import { isMdiIcon, loadMdiPaths, loadedMdiPaths, mdiPath } from './mdiIcons';

interface Props {
  /** "mdi:weather-night" (Home Assistant style) or a Lucide name ("Moon"). */
  name: string;
  size: number;
  /** Lucide only: MDI glyphs are filled shapes. */
  strokeWidth?: number;
  className?: string;
}

export default function CardIcon({ name, size, strokeWidth, className }: Props) {
  if (isMdiIcon(name)) return <MdiIcon name={name} size={size} className={className} />;
  return <LucideIcon name={name} size={size} strokeWidth={strokeWidth} className={className} />;
}

function MdiIcon({ name, size, className }: Omit<Props, 'strokeWidth'>) {
  const [paths, setPaths] = useState(loadedMdiPaths);

  useEffect(() => {
    if (paths) return;
    let alive = true;
    loadMdiPaths()
      .then(p => { if (alive) setPaths(p); })
      .catch(() => { /* offline: keep the empty placeholder */ });
    return () => { alive = false; };
  }, [paths]);

  const d = paths ? mdiPath(paths, name) : undefined;
  // Unknown names render nothing, like unknown Lucide names; keep the slot while loading.
  if (paths && !d) return null;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {d && <path d={d} fill="currentColor" />}
    </svg>
  );
}
