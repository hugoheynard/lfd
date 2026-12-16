import { parisToday } from '../../../shared/paris-today';
import { expectedDayLabel } from './incoming-stock';

/** Le jour de Paris d'un instant, en toutes lettres : « 10 mars 2026 ». */
export function instantDayLabel(instant: string): string {
  return expectedDayLabel(parisToday(new Date(instant)));
}
