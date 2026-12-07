/**
 * Material Design Icons, named like Home Assistant does ("mdi:shield-home").
 * The full set is ~2.8 MB of SVG path data, so it is loaded on first use in
 * its own chunk instead of weighing on the main bundle.
 */

export const MDI_PREFIX = 'mdi:';

type MdiPaths = Map<string, string>;

let loaded: MdiPaths | null = null;
let loading: Promise<MdiPaths> | null = null;

export function isMdiIcon(icon: string): boolean {
  return icon.startsWith(MDI_PREFIX);
}

/** "mdi:shield-home" → "mdiShieldHome", the export name used by @mdi/js. */
function exportName(icon: string): string {
  return 'mdi' + icon
    .slice(MDI_PREFIX.length)
    .trim()
    .toLowerCase()
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

/**
 * "mdiShieldHome" → "mdi:shield-home". Digits are split off ("dice-d-20" for
 * "dice-d20"), which still maps back to the same export.
 */
function iconName(key: string): string {
  return MDI_PREFIX + key
    .slice(3)
    .replace(/([A-Z])(?=[A-Z])/g, '$1-')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([a-zA-Z])(\d)/g, '$1-$2')
    .toLowerCase();
}

export function loadMdiPaths(): Promise<MdiPaths> {
  if (loaded) return Promise.resolve(loaded);
  if (loading) return loading;
  const pending = import('@mdi/js')
    .then(mod => {
      const paths: MdiPaths = new Map();
      // The namespace also carries a synthetic `default`; keep only the path strings.
      for (const [key, value] of Object.entries(mod)) {
        if (typeof value === 'string') paths.set(key, value);
      }
      loaded = paths;
      return paths;
    })
    .catch((err: unknown) => {
      // Let a later render retry (e.g. after the network comes back).
      loading = null;
      throw err;
    });
  loading = pending;
  return pending;
}

/** Already-loaded icon set, so icons render synchronously after the first load. */
export function loadedMdiPaths(): MdiPaths | null {
  return loaded;
}

export function mdiPath(paths: MdiPaths, icon: string): string | undefined {
  return paths.get(exportName(icon));
}

/** Icon names matching a query, names starting with it first. */
export function searchMdiIcons(paths: MdiPaths, query: string, limit: number): string[] {
  const q = query.toLowerCase().replace(MDI_PREFIX, '').replace(/[\s-]/g, '');
  if (!q) return [];
  const starts: string[] = [];
  const contains: string[] = [];
  for (const key of paths.keys()) {
    const flat = key.slice(3).toLowerCase();
    if (flat.startsWith(q)) {
      starts.push(key);
      if (starts.length >= limit) break;
    } else if (contains.length < limit && flat.includes(q)) {
      contains.push(key);
    }
  }
  return [...starts, ...contains].slice(0, limit).map(iconName);
}
