/** Ce qu'une société a commandé, en chiffres. */
export interface CompanyOrderActivity {
  readonly companyId: string;
  /** Commandes passées et réglées ou au compte ; offertes comprises. */
  readonly orders: number;
  readonly pickups: number;
  readonly deliveries: number;
  /** Parmi `orders`, celles que l'équipe a saisies. */
  readonly placedByStaff: number;
  /** Le chiffre d'affaires, au périmètre du cockpit ; hors offertes. */
  readonly revenueTtcCents: number;
  readonly revenueHtCents: number;
}

/**
 * **Ce que chaque société a commandé** — la lecture que les commandes publient
 * pour l'export des comptes clients. Elles seules savent ce qui compte : ni
 * brouillon, ni annulée, ni carte en attente ou refusée.
 *
 * Une commande compte à la société qui l'a passée, jamais à son principal :
 * sommer la colonne ne compte rien deux fois.
 */
export abstract class CompanyOrderActivityReader {
  /** Les sociétés qui ont commandé ; les autres n'y figurent pas. */
  abstract all(): Promise<readonly CompanyOrderActivity[]>;
}
