import { inject, Injectable } from '@angular/core';
import type {
  CollectionCycleView,
  CollectionProcedureListView,
  CollectionProcedureView,
} from '@lfd/backoffice-contracts';
import type { LegalEntityView } from '@lfd/contracts';

import { CompanyWrites } from '../../comptes-clients/company-cache/company-writes';

/** Au-delà, la copie n'est plus montrée, même le temps de la relire. */
export const PROCEDURE_MEMORY_MAX_AGE_MS = 5 * 60 * 1000;

/** Les lectures gardées par sorte d'écran ; la plus ancienne s'oublie. */
const MAX_ENTRIES = 20;

/** La table des clôtures d'une société. */
export interface RememberedList {
  readonly entities: readonly LegalEntityView[];
  /** La société montrée ; `null` : aucune en service. */
  readonly entityId: string | null;
  readonly list: CollectionProcedureListView | null;
}

/** Le détail d'une clôture. */
export interface RememberedDetail {
  readonly entities: readonly LegalEntityView[];
  readonly view: CollectionProcedureView;
  readonly cycle: CollectionCycleView;
}

interface Entry<T> {
  readonly value: T;
  readonly readAt: number;
  readonly writes: number;
}

/** Une sorte de lecture, par clé. */
class Readings<T> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(private readonly writes: CompanyWrites) {}

  /** La dernière lecture, tant que ce poste n'a rien écrit depuis son départ. */
  recall(key: string): T | null {
    const entry = this.entries.get(key);
    return entry !== undefined &&
      entry.writes === this.writes.version() &&
      Date.now() - entry.readAt <= PROCEDURE_MEMORY_MAX_AGE_MS
      ? entry.value
      : null;
  }

  /** Lit, et garde le résultat sous le cran de DÉPART : une écriture pendant la lecture la périme. */
  async read(key: string, load: () => Promise<T>): Promise<T> {
    const writes = this.writes.version();
    const value = await load();
    this.entries.delete(key);
    this.entries.set(key, { value, readAt: Date.now(), writes });
    for (const oldest of this.entries.keys()) {
      if (this.entries.size <= MAX_ENTRIES) break;
      this.entries.delete(oldest);
    }
    return value;
  }
}

/**
 * **La dernière lecture des écrans du prélèvement**, montrée à la réouverture
 * le temps de la relire. Elle ne remplace jamais une lecture : chaque ouverture
 * relit le serveur, et l'écran bloque ses gestes tant qu'il montre la copie.
 *
 * Ce que ce poste a écrit la périme ({@link CompanyWrites}) : après un geste,
 * un écran n'affiche jamais l'état d'avant.
 */
@Injectable({ providedIn: 'root' })
export class ProcedureMemory {
  private readonly writes = inject(CompanyWrites);
  readonly lists = new Readings<RememberedList>(this.writes);
  readonly details = new Readings<RememberedDetail>(this.writes);
}

/** La clé d'une table : la société demandée par l'adresse, ou celle d'office. */
export function listKey(entityId: string | null, includeClosed: boolean): string {
  return `${entityId ?? ''}|${String(includeClosed)}`;
}
