import type { CardAccountEntities } from "../entities/card-account-entities.js";
import type { PaymentAccount } from "../value-objects/payment-account.js";

/**
 * **Le port d'écriture des rattachements compte → société** — il prend et
 * rend l'agrégat. Aucune suppression : la table la refuse.
 */
export abstract class CardAccountEntitiesRepository {
  /** Les rattachements du compte ; vide s'il n'en a aucun. */
  abstract load(account: PaymentAccount): Promise<CardAccountEntities>;

  /** Écrit les rattachements nés depuis le chargement ; une paire déjà écrite ne bouge pas. */
  abstract save(links: CardAccountEntities): Promise<void>;
}
