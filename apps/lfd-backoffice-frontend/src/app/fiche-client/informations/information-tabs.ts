import { inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import type { FoldTabItem } from 'fold-ng';
import { map } from 'rxjs';

import type { StepKey } from './activation-steps';

/** Les cinq sujets de la fiche Informations d'un client. */
export type InformationTab = 'identity' | 'users' | 'delivery' | 'billing' | 'danger';

/** Le paramètre d'adresse qui porte l'onglet : une fiche se partage ouverte au bon endroit. */
export const INFORMATION_TAB_PARAM = 'onglet';

/** La valeur lue dans l'adresse, en français : c'est elle qu'on voit et qu'on recopie. */
const SLUG_BY_TAB: Readonly<Record<InformationTab, string>> = {
  identity: 'identite',
  users: 'utilisateurs',
  delivery: 'livraison',
  billing: 'facturation-paiement',
  danger: 'danger',
};

const TABS: readonly FoldTabItem<InformationTab>[] = [
  { key: 'identity', label: 'Identité' },
  { key: 'users', label: 'Utilisateurs' },
  { key: 'billing', label: 'Facturation et paiement' },
  { key: 'delivery', label: 'Livraison et retrait' },
  { key: 'danger', label: 'Zone de danger' },
];

/**
 * L'onglet où se règle chaque étape de la liste « à compléter ». Un `Record`
 * sur `StepKey` : une étape neuve ne compile pas sans dire où elle se règle.
 */
const TAB_BY_STEP: Readonly<Record<StepKey, InformationTab>> = {
  enseigne: 'identity',
  legal: 'identity',
  vat: 'identity',
  kbis: 'identity',
  kbis_verify: 'identity',
  chorus: 'identity',
  holder: 'users',
  telephone: 'users',
  delivery: 'delivery',
  billing: 'billing',
  means: 'billing',
  bank_account: 'billing',
  mandate: 'billing',
};

function isStepKey(key: string): key is StepKey {
  return Object.hasOwn(TAB_BY_STEP, key);
}

/** L'onglet d'une étape, ou `null` pour une clé inconnue. */
export function tabOfStep(key: string): InformationTab | null {
  return isStepKey(key) ? TAB_BY_STEP[key] : null;
}

/**
 * La barre : un point sur chaque onglet où il manque quelque chose, sans quoi
 * les onglets cacheraient ce qu'une page unique montrait. « Zone de danger »
 * n'y est que si elle porte un geste : supprimer, résilier, retirer un paiement.
 */
export function informationTabs(
  steps: readonly { readonly key: string }[],
  hasDanger: boolean,
): readonly FoldTabItem<InformationTab>[] {
  const incomplete = new Set(steps.map((step) => tabOfStep(step.key)));
  return TABS.filter((tab) => tab.key !== 'danger' || hasDanger).map((tab) =>
    incomplete.has(tab.key) ? { ...tab, dot: 'warning', dotLabel: 'à compléter' } : tab,
  );
}

/** L'onglet que dit l'adresse ; « Identité » quand elle ne dit rien, ou rien qu'on connaisse. */
export function informationTabFromQuery(slug: string | null): InformationTab {
  return TABS.find((tab) => SLUG_BY_TAB[tab.key] === slug)?.key ?? 'identity';
}

/** Ce que l'adresse porte pour cet onglet — rien pour « Identité », l'onglet par défaut. */
export function queryForInformationTab(tab: InformationTab): string | null {
  return tab === 'identity' ? null : SLUG_BY_TAB[tab];
}

/** Les paramètres d'un lien vers un onglet précis de la fiche Informations. */
export function informationTabParams(tab: InformationTab): Readonly<Record<string, string>> {
  const slug = queryForInformationTab(tab);
  return slug === null ? {} : { [INFORMATION_TAB_PARAM]: slug };
}

/** L'onglet ouvert et le geste qui en change — l'adresse est le seul état. */
export interface InformationTabState {
  readonly tab: Signal<InformationTab>;
  choose(tab: InformationTab): Promise<unknown>;
}

/**
 * Lit l'onglet dans l'adresse (`?onglet=`), et en change en la réécrivant sans
 * ajouter d'entrée à l'historique. À appeler dans un contexte d'injection.
 */
export function injectInformationTab(): InformationTabState {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const tab = toSignal(
    route.queryParamMap.pipe(
      map((params) => informationTabFromQuery(params.get(INFORMATION_TAB_PARAM))),
    ),
    {
      initialValue: informationTabFromQuery(
        route.snapshot.queryParamMap.get(INFORMATION_TAB_PARAM),
      ),
    },
  );
  return {
    tab,
    choose: (next) =>
      router.navigate([], {
        relativeTo: route,
        queryParams: { [INFORMATION_TAB_PARAM]: queryForInformationTab(next) },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }),
  };
}
