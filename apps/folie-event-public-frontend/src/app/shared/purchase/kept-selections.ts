import { inject, Injectable } from '@angular/core';
import { DOCUMENT } from '@angular/common';

const PREFIX = 'folie-event:achat:';
const KEPT_MS = 86_400_000;
const SECRET_BYTES = 32;

/** Une sélection commencée ici. `id` est `null` tant que l'API n'a pas répondu. */
export interface KeptSelection {
  readonly id: string | null;
  readonly secret: string;
  readonly keptAt: number;
}

/**
 * **La sélection de l'acheteur, dans ce navigateur** : une par soirée, pour
 * reprendre après un onglet tué. Le secret y est, l'adresse e-mail non. Une
 * entrée de plus d'un jour s'efface ; avant, elle reste, même payée : c'est elle
 * qui dit, page rechargée, qu'il ne faut pas payer de nouveau.
 *
 * Un navigateur qui refuse le stockage garde l'achat en mémoire, le temps de la
 * page.
 */
@Injectable({ providedIn: 'root' })
export class KeptSelections {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly memory = new Map<string, string>();

  get(slug: string): KeptSelection | null {
    const raw = this.read(PREFIX + slug);
    const kept = raw === null ? null : parsed(raw);
    if (kept !== null && Date.now() - kept.keptAt > KEPT_MS) {
      this.forget(slug);
      return null;
    }
    return kept;
  }

  /** Un secret neuf, rangé AVANT d'être envoyé : la réponse peut se perdre. */
  start(slug: string): KeptSelection {
    const bytes = crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
    const secret = btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
    return this.keep(slug, { id: null, secret, keptAt: Date.now() });
  }

  opened(slug: string, kept: KeptSelection, id: string): KeptSelection {
    return this.keep(slug, { ...kept, id });
  }

  forget(slug: string): void {
    this.memory.delete(PREFIX + slug);
    try {
      this.window?.localStorage.removeItem(PREFIX + slug);
    } catch {
      // Stockage refusé : il n'y avait que la mémoire.
    }
  }

  private keep(slug: string, kept: KeptSelection): KeptSelection {
    const raw = JSON.stringify(kept);
    this.memory.set(PREFIX + slug, raw);
    try {
      this.window?.localStorage.setItem(PREFIX + slug, raw);
    } catch {
      // Stockage refusé ou plein : la mémoire tient le temps de la page.
    }
    return kept;
  }

  private read(key: string): string | null {
    try {
      return this.window?.localStorage.getItem(key) ?? this.memory.get(key) ?? null;
    } catch {
      return this.memory.get(key) ?? null;
    }
  }
}

function parsed(raw: string): KeptSelection | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' &&
      value !== null &&
      'id' in value &&
      (value.id === null || typeof value.id === 'string') &&
      'secret' in value &&
      typeof value.secret === 'string' &&
      'keptAt' in value &&
      typeof value.keptAt === 'number'
      ? { id: value.id, secret: value.secret, keptAt: value.keptAt }
      : null;
  } catch {
    return null;
  }
}
