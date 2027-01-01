const drawn = (paths: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

/** Les dessins que fold n'a pas ; leurs noms se déclarent dans `fold-icons.d.ts`. */
export const DOOR_ICONS = {
  offline: drawn(
    '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M12 20h.01M19 13a10 10 0 0 0-2.4-1.6"/>',
  ),
  outgoing: drawn('<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>'),
  battery: drawn(
    '<rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21 11v3M7 11v3M10.5 11v3"/>',
  ),
  camera: drawn('<path d="M4 8h3l2-2h6l2 2h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  find: drawn('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>'),
  add: drawn('<path d="M12 5v14M5 12h14"/>'),
  less: drawn('<path d="M5 12h14"/>'),
  tick: drawn('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  attention: drawn('<path d="M12 6v7M12 17v.2"/>'),
  more: drawn(
    '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  ),
} as const;
