import type { ExternalOrderNumberScope } from "../entities/external-order-number-scope.js";

/**
 * Port d'**écriture** du réglage « Ce client donne une référence de commande »
 * (plan `plan-numero-de-commande-externe.md`, X2) — il prend et rend
 * l'agrégat {@link ExternalOrderNumberScope}. L'écran le lit par
 * `ExternalOrderNumberScopeReader`, la passation par
 * `ExternalOrderNumberPolicy` : ce port ne sert que le geste.
 */
export abstract class ExternalOrderNumberScopeRepository {
  /** La société, ses sites d'aujourd'hui et leur réglage ; `null` : société inconnue. */
  abstract load(companyId: string): Promise<ExternalOrderNumberScope | null>;

  /** Écrit les lignes que l'agrégat demande, avec sa trace ; rien s'il n'a rien changé. */
  abstract save(scope: ExternalOrderNumberScope): Promise<void>;
}
