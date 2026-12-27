import type { ProductionPlanArrestView } from '@lfd/backoffice-contracts';

/** Le mode d'arrêt du plan ; `unknown` : pas le droit de le lire, ou lecture ratée. */
export type KnownArrestMode = ProductionPlanArrestView['mode'] | 'unknown';

/** Une conséquence : ce qui arrive, puis ce qui en découle. */
export interface PlanConsequence {
  readonly lead: string;
  readonly rest: string;
}

/**
 * **Ce que l'heure d'arrêt fait au plan du fournil**, selon qui l'arrête.
 * `when` est l'heure en tête de phrase (« La veille à 23:00 »). Sans le mode,
 * la phrase reste vraie dans les deux.
 */
export function planConsequenceOf(when: string, mode: KnownArrestMode): PlanConsequence {
  switch (mode) {
    case 'automatic':
      return {
        lead: `${when}, le plan du fournil s'arrête tout seul.`,
        rest: "La liste à coliser et les tournées partent, les paiements en suspens sont annulés. Une commande à fabriquer pour ce jour n'est plus acceptée, même saisie par l'équipe.",
      };
    case 'manual':
      return {
        lead: `${when}, le plan du fournil peut être arrêté à la main.`,
        rest: "La liste à coliser et les tournées partent à cet arrêt, et les paiements en suspens sont annulés. D'ici là, l'équipe peut encore saisir une commande, qui entre au plan ; les clients ne le peuvent plus. Si personne ne l'arrête, l'arrêt de secours le fait.",
      };
    case 'unknown':
      return {
        lead: `Le plan du fournil ne s'arrête pas avant : ${when.charAt(0).toLowerCase()}${when.slice(1)}.`,
        rest: 'La liste à coliser et les tournées partent à son arrêt, et les paiements en suspens sont annulés.',
      };
  }
}
