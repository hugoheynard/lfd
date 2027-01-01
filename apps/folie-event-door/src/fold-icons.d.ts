import type { DOOR_ICONS } from './app/device/door-icons';

/** Les noms que la porte ajoute au jeu de fold : dérivés du catalogue, jamais recopiés. */
declare module 'fold-ng' {
  interface FoldCustomIcons extends Record<keyof typeof DOOR_ICONS, true> {}
}
