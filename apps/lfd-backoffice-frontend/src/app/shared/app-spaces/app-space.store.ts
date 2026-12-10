import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { APP_SPACES, spaceOfUrl, type AppSpace, type AppSpaceKey } from './app-spaces';

/**
 * Ce que chaque espace ouvre à la personne connectée : l'adresse où le
 * sélecteur la mène, ou `null` si aucune entrée de l'espace ne lui est ouverte.
 *
 * Des fonctions et non des droits : la racine sait déjà quelles entrées du
 * menu elle montre (`canSeeAccounting`, `canSeeAdmin`…), et recopier ces droits
 * ici ferait deux vérités qui divergeraient à la première entrée ajoutée.
 */
export type AppSpaceAccess = Readonly<Record<AppSpaceKey, () => string | null>>;

/** Un espace ouvert à la personne, avec l'adresse où le choisir la mène. */
export interface OpenAppSpace extends AppSpace {
  readonly entry: string;
}

/**
 * **L'espace ouvert, et ceux qu'on peut ouvrir.**
 *
 * L'espace se déduit de l'adresse à chaque navigation, jamais d'un choix
 * retenu. Une seule nuance : une adresse d'un espace fermé à la personne (la
 * documentation, pour qui n'a que l'Admin) garde le menu d'un espace ouvert —
 * sinon le rail se viderait de toutes ses entrées.
 */
@Injectable({ providedIn: 'root' })
export class AppSpaceStore {
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  private readonly access = signal<AppSpaceAccess | null>(null);

  /** L'espace que l'adresse nomme, ouvert ou non à la personne. */
  readonly urlSpace = computed<AppSpaceKey>(() => spaceOfUrl(this.url()));

  /** Les espaces ouverts à la personne, dans l'ordre de la table. */
  readonly openSpaces = computed<readonly OpenAppSpace[]>(() => {
    const access = this.access();
    if (access === null) {
      return [];
    }
    return APP_SPACES.flatMap((space) => {
      const entry = access[space.key]();
      return entry === null ? [] : [{ ...space, entry }];
    });
  });

  /** L'espace dont le menu s'affiche. */
  readonly space = computed<AppSpaceKey>(() => {
    const fromUrl = this.urlSpace();
    const open = this.openSpaces();
    if (open.length === 0 || open.some((space) => space.key === fromUrl)) {
      return fromUrl;
    }
    return open[0]?.key ?? fromUrl;
  });

  /** Le sélecteur n'a de sens qu'avec deux espaces au moins. */
  readonly canSwitch = computed(() => this.openSpaces().length > 1);

  /** Branche ce que la racine sait des entrées ouvertes. Appelée une fois, par elle. */
  bindAccess(access: AppSpaceAccess): void {
    this.access.set(access);
  }
}
