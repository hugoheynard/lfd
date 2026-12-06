import type { AccountAlertView } from "@lfd/backoffice-contracts";

import type { AlertDraft } from "../evaluate-order.js";

/** Ce qu'il faut pour inscrire une alerte au journal d'un compte. */
export interface AlertToRecord extends AlertDraft {
  readonly companyId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly occurredAt: Date;
}

/**
 * Une alerte telle que le journal la garde : la vue, sans le nom de qui l'a
 * acquittée — résolu par le handler de lecture auprès de l'annuaire (
 * `architecture-journalisation.md` §12, D3).
 */
export type StoredAccountAlert = Omit<AccountAlertView, "acknowledgedByName">;

/**
 * Le journal des alertes d'un compte.
 *
 * `record` est **idempotent** : un événement rejoué (reprise de file, redémarrage,
 * double publication) ne double pas le journal. C'est la clé `kind:orderId` qui
 * le garantit en base, pas une vérification applicative qui perdrait la course.
 */
export abstract class AccountAlertRepository {
  abstract record(alerts: readonly AlertToRecord[]): Promise<void>;

  abstract listForCompany(companyId: string): Promise<StoredAccountAlert[]>;

  /** Acquitter est idempotent : ré-acquitter ne réécrit pas l'auteur d'origine. */
  abstract acknowledge(id: string, staffUserId: string, at: Date): Promise<void>;

  /** Le compte d'alertes **non acquittées**, par société — pour la pastille. */
  abstract countUnacknowledged(): Promise<ReadonlyMap<string, number>>;
}
