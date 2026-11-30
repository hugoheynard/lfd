import type { DeliveryStopOrderState } from "@lfd/contracts";

/** Un arrêt resté ouvert d'une tournée partie, avec ce que l'écran des rattrapages en montre. */
export interface OpenStop {
  readonly stopId: string;
  readonly roundId: string;
  readonly vehicleName: string;
  readonly passage: number;
  /** `AAAA-MM-JJ` — le jour de la tournée. */
  readonly serviceDay: string;
  readonly departedAt: Date;
  /** `null` : la tournée n'a jamais été déclarée rentrée. */
  readonly returnedAt: Date | null;
  readonly orderId: string;
  /** Le numéro figé au départ ; `""` sans instantané. */
  readonly reference: string;
  /** Le client figé au départ ; `""` sans instantané. */
  readonly customerLabel: string;
  /** L'adresse livrée figée au départ, en une ligne ; `""` sans elle. */
  readonly address: string;
  /** Où en est la commande, dit par le commerce. */
  readonly orderState: DeliveryStopOrderState;
}

/** Une page d'arrêts ouverts, et leur nombre total. */
export interface OpenStopsPage {
  readonly stops: readonly OpenStop[];
  readonly total: number;
}

/**
 * **Les arrêts restés ouverts**, publiés par la livraison pour l'onglet
 * « Arrêts ouverts » des rattrapages
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Déclaré ET implémenté par la livraison, lu par la comptabilité
 * du commerce : les tournées et leurs arrêts sont à elle, et c'est elle qui
 * sait ce qu'« ouvert » veut dire.
 *
 * Le critère est celui de « Non remis » : arrêt de commande ni retiré ni
 * clos, tournée PARTIE, et rentrée — ou d'un jour antérieur à `today`. Par
 * jour, puis tournée et position ; compté et paginé par la base, jamais
 * chargé en entier.
 */
export abstract class OpenStopsReader {
  /** `search` : le client cherché dans le nom figé au départ, sans casse ; `null` : tous. */
  abstract page(
    today: string,
    window: { readonly offset: number; readonly limit: number },
    search?: string | null,
  ): Promise<OpenStopsPage>;
}
