import type { CompanyContactMode } from "@lfd/backoffice-contracts";
import type { CompanyStatus, OrderOrigin } from "@lfd/contracts";

/** Un compte à qui l'on peut demander une commande. */
export interface RemindableCompany {
  readonly companyId: string;
  readonly reference: string;
  readonly name: string;
  readonly status: CompanyStatus;
  readonly parent: { readonly id: string; readonly name: string } | null;
  readonly contactName: string;
  readonly contactPhone: string;
}

/** Un contact noté, tel que le journal l'a écrit. */
export interface NotedReminder {
  readonly companyId: string;
  /** L'instant où il a été noté. */
  readonly notedAt: Date;
  /** Le jour de l'échange, `AAAA-MM-JJ` : la veille d'une note faite après coup. */
  readonly day: string;
  readonly mode: CompanyContactMode;
  readonly by: string | null;
  readonly note: string | null;
}

/** Une commande vivante passée après un contact. */
export interface OrderSinceContact {
  readonly companyId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedAt: Date;
  readonly serviceDay: string | null;
  readonly origin: OrderOrigin;
}

/**
 * **Ce qu'il faut pour relancer les clients** : des lectures par lot, jamais
 * une par compte.
 *
 * Une commande vivante n'est ni un brouillon ni une commande annulée — la règle
 * des réguliers absents (`OrderRhythmReader`). Réglée ou non, elle compte : on
 * n'appelle pas un client parce que sa carte n'est pas encore passée.
 */
export abstract class OrderRemindersReader {
  /** Tous les comptes, sous-comptes compris, sauf supprimés et résiliés. */
  abstract companies(): Promise<readonly RemindableCompany[]>;
  /** La dernière commande vivante de chaque compte qui en a une. */
  abstract lastOrders(): Promise<ReadonlyMap<string, Date>>;
  /** Les comptes qui ont une commande vivante pour `day`. */
  abstract orderedFor(day: string): Promise<ReadonlySet<string>>;
  /** Les contacts notés depuis `since`. */
  abstract contactsSince(since: Date): Promise<readonly NotedReminder[]>;
  /**
   * Les commandes vivantes passées par chaque compte après l'instant donné. Un
   * complément constaté après coup n'en est pas une : l'équipe y corrige une
   * commande déjà servie.
   */
  abstract ordersAfter(since: ReadonlyMap<string, Date>): Promise<readonly OrderSinceContact[]>;
}
