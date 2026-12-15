/** Le geste qui a né un complément : un article en plus, ou un article remplacé. */
export type SupplementGesture = "supplement" | "substitution" | "gesture";

/**
 * **Un lien d'un complément à sa commande d'origine**, tel que les commandes
 * le publient (`order_supplement`) : la fiche commande du back-office et le
 * bon de livraison le lisent pour dire qu'une commande est un rattrapage, ou
 * qu'elle en a reçu un. Le motif est un mot de l'équipe : le papier du client
 * ne l'imprime pas.
 */
export interface OrderSupplementLinkRecord {
  readonly supplementOrderId: string;
  readonly supplementOrderNumber: string;
  readonly originOrderId: string;
  readonly originOrderNumber: string;
  /** `AAAA-MM-JJ` : le jour de réception de l'origine, `null` sans remise. */
  readonly originReceivedOn: string | null;
  readonly gesture: SupplementGesture;
  /** Le motif en toutes lettres, « Libellé — texte ». */
  readonly reason: string;
  readonly recordedAt: Date;
  readonly recordedByStaffId: string;
  /** La proposition validée qui l'a écrit — opaque. */
  readonly proposalId: string;
  /** Ramené sur le bon de son origine, et annulé en doublon d'elle ; absent sinon. */
  readonly movedToNote?: true;
}

/**
 * Port de **lecture** des liens de complément que les commandes publient :
 * ceux dont une des commandes demandées est l'origine ou le complément, par
 * ordre d'écriture. Une seule lecture par lot. Séparé de l'écriture
 * (`SupplementLinks`, ISP).
 *
 * Un complément « geste commercial » **ramené** sur le bon de son origine n'est
 * plus un complément d'elle : il n'y est que si on demande le complément
 * lui-même, sans son origine — sa fiche et son bon disent encore d'où il vient.
 */
export abstract class OrderSupplementLinksReader {
  abstract linksOf(orderIds: readonly string[]): Promise<readonly OrderSupplementLinkRecord[]>;
}

/** Aucun lien : rien à dire de plus. */
export class NoOrderSupplementLinks extends OrderSupplementLinksReader {
  linksOf(): Promise<readonly OrderSupplementLinkRecord[]> {
    return Promise.resolve([]);
  }
}
