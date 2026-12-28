import type { CompanyContactMode, ReminderPersonView } from "@lfd/backoffice-contracts";
import type { CompanyMemberRole, CompanyStatus, OrderOrigin } from "@lfd/contracts";

/** Un compte à qui l'on peut demander une commande. */
export interface RemindableCompany {
  readonly companyId: string;
  readonly reference: string;
  readonly name: string;
  readonly status: CompanyStatus;
  readonly parent: { readonly id: string; readonly name: string } | null;
  readonly contactName: string;
  readonly contactPhone: string;
  readonly contactRole: CompanyMemberRole | null;
  /** Le détenteur en tête, puis le carnet. */
  readonly contacts: readonly ReminderPersonView[];
}

/** Un contact noté, tel que le journal l'a écrit. */
export interface NotedReminder {
  readonly contactId: string;
  readonly companyId: string;
  /** L'instant où il a été noté. */
  readonly notedAt: Date;
  /** Le jour de l'échange, `AAAA-MM-JJ` : la veille d'une note faite après coup. */
  readonly day: string;
  readonly mode: CompanyContactMode;
  readonly by: string | null;
  readonly note: string | null;
}

/** La dernière commande vivante d'un compte. */
export interface LastOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedAt: Date;
  /** Le HT commandé ; `null` : commande interne, sans montant à montrer. */
  readonly pretaxCents: number | null;
  /** Aucune autre commande vivante, offertes à part. */
  readonly isFirst: boolean;
}

/**
 * Les dernières commandes de chaque compte. Une commande offerte par l'équipe
 * est du démarchage, pas une commande du client (décidé par Hugo le
 * 2026-12-27) ; une commande interne d'un de nos restaurants, elle, en est une.
 */
export interface LastOrders {
  readonly ordered: ReadonlyMap<string, LastOrder>;
  /** L'instant de la dernière commande offerte. */
  readonly offered: ReadonlyMap<string, Date>;
}

/** Les commandes vivantes d'un jour de service. */
export interface DayOrders {
  /** Combien par compte, sans les offertes ; absent : aucune. */
  readonly byCompany: ReadonlyMap<string, number>;
  /** Toutes, offertes et particuliers compris. */
  readonly total: number;
  readonly offered: number;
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
  /** La dernière commande vivante de chaque compte, et la dernière offerte. */
  abstract lastOrders(): Promise<LastOrders>;
  /** Les commandes vivantes pour `day`. */
  abstract ordersFor(day: string): Promise<DayOrders>;
  /** Les contacts notés depuis `since`, sans ceux annulés. */
  abstract contactsSince(since: Date): Promise<readonly NotedReminder[]>;
  /**
   * Les commandes vivantes, non offertes, passées par chaque compte après l'instant donné. Un
   * complément constaté après coup n'en est pas une : l'équipe y corrige une
   * commande déjà servie.
   */
  abstract ordersAfter(since: ReadonlyMap<string, Date>): Promise<readonly OrderSinceContact[]>;
}
