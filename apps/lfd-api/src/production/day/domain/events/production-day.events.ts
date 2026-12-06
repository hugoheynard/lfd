import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";

/**
 * **Les faits de la journée de production** (plan
 * `documentation/journalisation/plan-journal-d-activite.md`, lot 1, tranche (d),
 * 2026-09-19).
 *
 * Arrêter une journée décide ce que le fournil fabrique et fait passer ses
 * commandes `confirmed` chez le commerce ; la reprendre y ajoute ce qui est
 * arrivé depuis. La table le dit (`closed_at`, `retaken_at`/`retaken_by`), mais
 * elle ne garde que le DERNIER retirage et n'a jamais nommé qui avait arrêté la
 * journée. Le journal en est la mémoire.
 *
 * La charge ne recopie pas le plan : le nombre de commandes inscrites suffit à
 * relire le geste, et la fiche de la journée porte le détail.
 *
 * ⚠️ **Ce ne sont PAS les événements du canal.** `ProductionDayClosedEvent`
 * (`channels/commerce/`) est ce que le commerce écoute pour confirmer ses
 * commandes ; c'est un fait de la boîte d'envoi (depuis le 2026-10-04), écrit
 * aussi à chaque réannonce, et livré par le relais APRÈS la validation. Ces
 * faits-ci vont au journal, et seulement quand quelque chose a changé. Les
 * confondre ferait journaliser les réannonces.
 */
export const PRODUCTION_DAY_FACTS = {
  closed: "production_day.closed",
  retaken: "production_day.retaken",
  reopened: "production_day.reopened",
  resupplyLaunched: "production_day.resupply_launched",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/** Le sujet : la journée, désignée par sa date de service — sa clé en base. */
const SUBJECT_TYPE = "production_day";

/**
 * La charge d'un fait de journée. Son libellé (D6 du plan des phrases) est la
 * date de service elle-même : une journée n'a pas d'autre nom, et c'est
 * l'écran qui la dit en français.
 */
function dayPayload(serviceDay: string, absorbed: number): Record<string, unknown> {
  return { subjectLabel: serviceDay, serviceDay, absorbed };
}

/**
 * Fait : **la journée est arrêtée** — `absorbed` commandes inscrites au plan.
 *
 * `automatic: true` quand c'est le tour de l'arrêt automatique qui l'a arrêtée
 * (plan `arret-du-plan.md`, S7, lot A2) : l'acteur est alors le système
 * (`auto-close`), qui n'a pas de nom, et le journal dit « automatiquement ».
 * Absente pour un geste du staff — les lignes d'avant restent valides.
 */
export class ProductionDayClosedJournalEvent implements JournaledEvent {
  constructor(
    /** `AAAA-MM-JJ`. */
    readonly serviceDay: string,
    readonly absorbed: number,
    readonly automatic = false,
  ) {}

  journalFact(): JournalFact {
    const payload = dayPayload(this.serviceDay, this.absorbed);
    return {
      type: PRODUCTION_DAY_FACTS.closed,
      subjectType: SUBJECT_TYPE,
      subjectId: this.serviceDay,
      payload: this.automatic ? { ...payload, automatic: true } : payload,
    };
  }
}

/**
 * Fait : **le tirage est repris** — `absorbed` commandes arrivées depuis sont
 * entrées au plan. Jamais émis à zéro : un retirage qui n'absorbe rien n'écrit
 * rien.
 */
export class ProductionDayRetakenJournalEvent implements JournaledEvent {
  constructor(
    /** `AAAA-MM-JJ`. */
    readonly serviceDay: string,
    readonly absorbed: number,
  ) {}

  journalFact(): JournalFact {
    return {
      type: PRODUCTION_DAY_FACTS.retaken,
      subjectType: SUBJECT_TYPE,
      subjectId: this.serviceDay,
      payload: dayPayload(this.serviceDay, this.absorbed),
    };
  }
}

/**
 * Fait : **la journée est rouverte** (2026-10-14) — `absorbed` commandes
 * retirées du plan, rendues aux clients. Le nom du champ est celui des deux
 * autres faits de journée : la phrase du back-office les lit de la même façon.
 */
export class ProductionDayReopenedJournalEvent implements JournaledEvent {
  constructor(
    /** `AAAA-MM-JJ`. */
    readonly serviceDay: string,
    readonly released: number,
  ) {}

  journalFact(): JournalFact {
    return {
      type: PRODUCTION_DAY_FACTS.reopened,
      subjectType: SUBJECT_TYPE,
      subjectId: this.serviceDay,
      payload: dayPayload(this.serviceDay, this.released),
    };
  }
}

/**
 * Fait : **un réassort « au plus tôt » est lancé** (R4a,
 * `reassort-boutiques/au-plus-tot.md`) — entré au plan du jour par le
 * geste du fournil. Le réassort se cite par son nom et son point, figés au
 * lancement. `openedPlan` : la journée n'était pas arrêtée, et ce lancement
 * l'a ouverte arrêtée avec ce seul réassort (Q5) — le journal le dit en
 * clair, parce que c'est un plan d'un genre nouveau.
 */
export class ProductionResupplyLaunchedJournalEvent implements JournaledEvent {
  constructor(
    /** `AAAA-MM-JJ`. */
    readonly serviceDay: string,
    readonly resupply: {
      readonly resupplyId: string;
      readonly name: string | null;
      readonly siteLabel: string | null;
    },
    readonly openedPlan: boolean,
  ) {}

  journalFact(): JournalFact {
    return {
      type: PRODUCTION_DAY_FACTS.resupplyLaunched,
      subjectType: SUBJECT_TYPE,
      subjectId: this.serviceDay,
      payload: {
        subjectLabel: this.serviceDay,
        serviceDay: this.serviceDay,
        resupplyId: this.resupply.resupplyId,
        resupplyName: this.resupply.name,
        siteLabel: this.resupply.siteLabel,
        openedPlan: this.openedPlan,
      },
    };
  }
}
