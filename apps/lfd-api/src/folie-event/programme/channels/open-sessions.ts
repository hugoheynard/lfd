import type { LatePaymentPolicy } from "../event/domain/entities/event-payment.js";
import type { Session } from "../event/domain/entities/session-list.js";
import type { TicketType } from "../event/domain/entities/ticket-type-list.js";
import type { ResaleSettings } from "../event/domain/value-objects/resale-settings.js";
import type { VatRate } from "../event/domain/value-objects/vat-rate.js";
import type { LocalizedText } from "../shared/domain/localized-text.js";

/**
 * Où en est l'événement pour le public : `closed` couvre le brouillon,
 * l'annulé et l'archivé, qu'aucune inscription ne distingue.
 */
export type OpenSessionStatus = "published" | "paused" | "closed";

/**
 * Ce qu'une sélection fige de l'événement à sa création, et le taux que ses
 * tarifs résolvent (`plan-e4.md`, § 5.1).
 */
export interface OpenSessionPayment {
  readonly vatRate: VatRate | null;
  readonly holdMinutes: number;
  readonly latePaymentPolicy: LatePaymentPolicy;
}

/** Une séance et ce qui s'y vend, au moment de la lecture. */
export interface OpenSession {
  readonly eventId: string;
  readonly legalEntityId: string;
  readonly title: LocalizedText;
  readonly status: OpenSessionStatus;
  /** Quand la page devient visible ; `null` : dès sa publication. */
  readonly opensAt: Date | null;
  /** La séance, sa capacité comprise. */
  readonly session: Session;
  /** L'équipe l'a déclaré complet : le public ne prend plus rien, même s'il reste des places. */
  readonly soldOut: boolean;
  /** Plus aucun billet au-delà : le début, ou la fin si on peut venir en cours de route. */
  readonly salesEndAt: Date;
  /** Les tarifs de l'événement, leurs quotas et leurs fenêtres de vente. */
  readonly ticketTypes: readonly TicketType[];
  /** Le nom du lieu, tel qu'un billet le copie ; `null` : sans lieu. */
  readonly venueName: string | null;
  /** Le nombre de billets offerts au plus, pour tout l'événement ; `null` : sans quota. */
  readonly offerQuota: number | null;
  /** Et par personne de l'équipe ; `null` : sans limite. */
  readonly offerQuotaPerStaff: number | null;
  /** La durée d'une sélection, le sort d'un paiement tardif, le taux de l'événement. */
  readonly payment: OpenSessionPayment;
  /** Comment les billets payés se revendent (`plan-e6.md`, § 6.1). */
  readonly resale: ResaleSettings;
}

/**
 * **Ce qui se vend à une séance** (`plan-e2.md`, § 5) : déclarée et tenue par
 * le programme, lue par la billetterie au moment d'inscrire, d'offrir ou
 * d'annuler un billet.
 *
 * 🔴 À appeler **dans la transaction de l'appelant** : la lecture verrouille
 * l'événement en partage (`FOR SHARE`) jusqu'à la fin de cette transaction.
 * Tant que les places ne sont pas prises, personne ne change la capacité, un
 * quota ni l'état ; un retrait ou une annulation simultanés passent avant ou
 * après, jamais pendant (§ 7).
 *
 * Elle rend des faits, pas un jugement : « ouverte » (§ 5.3) se décide chez
 * qui inscrit, avec son horloge.
 */
export abstract class OpenSessions {
  /** `null` : la séance n'existe pas, ou a été enlevée de son événement. */
  abstract of(sessionId: string): Promise<OpenSession | null>;
}
