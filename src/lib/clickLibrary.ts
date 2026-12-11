export type ClickTrackType = 'Blip' | 'Classic' | 'Cowbell' | 'Gentle' | 'Percussive' | 'Saw' | 'Woodblock';
export type ClickSubdivision = 'accents' | 'quarter' | 'eighth' | 'sixteenth';

export interface ClickLibrarySelection {
  type: ClickTrackType;
  subdivision: ClickSubdivision;
}

export const CLICK_TYPES: { id: ClickTrackType; label: string }[] = [
  { id: 'Classic',    label: 'Classic'    },
  { id: 'Blip',       label: 'Blip'       },
  { id: 'Woodblock',  label: 'Woodblock'  },
  { id: 'Cowbell',    label: 'Cowbell'    },
  { id: 'Percussive', label: 'Percussive' },
  { id: 'Gentle',     label: 'Gentle'     },
  { id: 'Saw',        label: 'Saw'        },
];

export const CLICK_SUBDIVISIONS: { id: ClickSubdivision; label: string; subBeats: number }[] = [
  { id: 'accents',   label: 'Acentos',    subBeats: 1 },
  { id: 'quarter',   label: '1/4',        subBeats: 1 },
  { id: 'eighth',    label: '1/8',        subBeats: 2 },
  { id: 'sixteenth', label: '1/16',       subBeats: 4 },
];

/**
 * Combinações de som e subdivisão que têm arquivo em `public/Click Tracks/` (v1.4.32). O Saw não
 * tem o 1/16: escolhido, o pedido dava 404 e o click manual e o click IA falhavam. O
 * `clickLibrary.test.ts` lê a pasta e confere esta tabela nos dois sentidos.
 */
export const CLICK_AVAILABLE: Readonly<Record<ClickTrackType, readonly ClickSubdivision[]>> = {
  Classic:    ['accents', 'quarter', 'eighth', 'sixteenth'],
  Blip:       ['accents', 'quarter', 'eighth', 'sixteenth'],
  Woodblock:  ['accents', 'quarter', 'eighth', 'sixteenth'],
  Cowbell:    ['accents', 'quarter', 'eighth', 'sixteenth'],
  Percussive: ['accents', 'quarter', 'eighth', 'sixteenth'],
  Gentle:     ['accents', 'quarter', 'eighth', 'sixteenth'],
  Saw:        ['accents', 'quarter', 'eighth'],
};

const STORAGE_KEY = 'clickLibrarySelection';

export const DEFAULT_CLICK: ClickLibrarySelection = { type: 'Classic', subdivision: 'quarter' };

const isClickType = (v: unknown): v is ClickTrackType => CLICK_TYPES.some((t) => t.id === v);
const subdivisionIndex = (v: unknown) => CLICK_SUBDIVISIONS.findIndex((s) => s.id === v);

/** O som tem o arquivo dessa subdivisão. */
export function isClickAvailable(type: ClickTrackType, subdivision: ClickSubdivision): boolean {
  return CLICK_AVAILABLE[type]?.includes(subdivision) ?? false;
}

/**
 * A combinação disponível mais perto da pedida: ela mesma, se tem arquivo; senão o mesmo som com
 * a subdivisão disponível mais próxima na ordem de `CLICK_SUBDIVISIONS` (no empate, a de antes);
 * subdivisão desconhecida fica com a do padrão (ou a primeira do som). Som desconhecido, ou sem
 * nenhuma subdivisão, volta pro `DEFAULT_CLICK`.
 */
export function nearestAvailableClick(type: unknown, subdivision: unknown): ClickLibrarySelection {
  if (!isClickType(type)) return { ...DEFAULT_CLICK };
  const available = CLICK_AVAILABLE[type];
  if (available.length === 0) return { ...DEFAULT_CLICK };
  const wanted = subdivisionIndex(subdivision);
  if (wanted < 0) {
    return { type, subdivision: available.includes(DEFAULT_CLICK.subdivision) ? DEFAULT_CLICK.subdivision : available[0] };
  }
  let best = available[0];
  let bestDistance = Infinity;
  for (const sub of available) {
    const distance = Math.abs(subdivisionIndex(sub) - wanted);
    if (distance < bestDistance || (distance === bestDistance && subdivisionIndex(sub) < subdivisionIndex(best))) {
      best = sub;
      bestDistance = distance;
    }
  }
  return { type, subdivision: best };
}

/**
 * Troca o som ou a subdivisão da escolha. Trocar pra um som que não tem a subdivisão marcada leva
 * a subdivisão pra disponível mais próxima (o Saw marcado em 1/16 fica em 1/8).
 */
export function changeClickSelection(current: ClickLibrarySelection, patch: Partial<ClickLibrarySelection>): ClickLibrarySelection {
  const next = { ...current, ...patch };
  return nearestAvailableClick(next.type, next.subdivision);
}

/** Dica (title) da subdivisão desligada pro som marcado. */
export function unavailableClickTitle(type: ClickTrackType, subdivision: ClickSubdivision): string {
  const label = CLICK_SUBDIVISIONS.find((s) => s.id === subdivision)?.label ?? subdivision;
  return `O som ${type} não tem ${label}.`;
}

/**
 * A escolha guardada neste aparelho, sempre uma combinação com arquivo: JSON estragado ou sem os
 * campos volta pro padrão; som ou subdivisão desconhecidos e combinação sem arquivo (o Saw 1/16
 * guardado antes da v1.4.32) viram a disponível mais próxima.
 */
export function loadClickSelection(): ClickLibrarySelection {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        const { type, subdivision } = saved as Record<string, unknown>;
        return nearestAvailableClick(type, subdivision);
      }
    }
  } catch { /* armazenamento indisponível ou JSON estragado: fica o padrão */ }
  return { ...DEFAULT_CLICK };
}

export function saveClickSelection(sel: ClickLibrarySelection): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sel));
}

export function getClickSampleUrl(type: ClickTrackType, subdivision: ClickSubdivision): string {
  const filename = `New Click -  ${type}-${subdivision}.wav`;
  // BASE_URL = '/' na web, './' no desktop (file://). Caminho absoluto quebra no Electron.
  return `${import.meta.env.BASE_URL}Click Tracks/${encodeURIComponent(filename)}`;
}
