import type { EventContent } from "./event-content.js";
import type { PaymentSettings } from "./event-payment.js";
import type { TicketType } from "./ticket-type-list.js";
import { resolveVatRate } from "./vat-resolution.js";

/**
 * Les comptes de carte prêts d'une société, tels que `payment` les rend
 * (`PaymentMethodsOfEntity`) : rattachés à elle, secrets posés.
 */
export type CardAccountsReady = readonly string[];

/** De quoi vendre, relu quand un geste touche aux prix ou au paiement d'un événement en ligne. */
export interface SaleReadiness {
  readonly cardAccounts: CardAccountsReady;
  /** La société a des CGV publiées : sans elles, l'acheteur n'aurait rien à accepter. */
  readonly salesTermsPublished: boolean;
}

/** Ce que l'événement ne sait pas de lui-même, relu au moment de publier. */
export interface PublicationConditions {
  readonly now: Date;
  readonly companyInService: boolean;
  /** Sans objet tant qu'aucun lieu n'est choisi. */
  readonly venueInService: boolean;
  readonly cardAccountsReady: CardAccountsReady;
  /**
   * Ce qui manque à la société pour facturer, en phrases, tel que la facture
   * le relit (`plan-e5.md`, § 12.5) : chaque achat payant a sa facture. Vide :
   * elle peut émettre.
   */
  readonly sellerCannotInvoice: readonly string[];
  readonly salesTermsPublished: boolean;
}

/**
 * Ce qui manque au contenu pour être en ligne, chaque manque dit comme un geste
 * à faire. Vide : rien ne manque. Se vérifie à la publication, **et** à chaque
 * écriture ensuite ({@link missingToStayOnline}).
 */
export function missingContent({
  details,
  sessions,
  ticketTypes,
  payment,
}: EventContent): readonly string[] {
  const paid = ticketTypes.filter((type) => type.priceCents > 0);
  return [
    ...(details.venueId === null ? ["choisissez un lieu"] : []),
    ...(sessions.length === 0 ? ["ajoutez une séance"] : []),
    ...(ticketTypes.length === 0 ? ["ajoutez un tarif"] : []),
    ...(details.posterUrl === null ? ["ajoutez une affiche"] : []),
    ...(paid.length === 0 ? [] : missingToSell(paid, payment)),
  ];
}

/**
 * Ce qu'il manque pour vendre des tarifs payants, dit comme des gestes. La
 * carte est le seul moyen ouvert : le virement attend la facture, qui seule
 * montre l'IBAN (`plan-e4.md`, § 3 bis). Que la société de l'événement offre
 * vraiment la carte se relit chez `payment` ({@link missingCardAccount}).
 */
function missingToSell(paid: readonly TicketType[], payment: PaymentSettings): readonly string[] {
  const untaxed = paid.filter((type) => resolveVatRate(payment, type) === null);
  const { paymentMethods: methods } = payment;
  return [
    ...(untaxed.length === 0
      ? []
      : [`donnez un taux de TVA à l'événement, ou à ${quoted(untaxed)}`]),
    ...(methods.includes("card") ? [] : ["cochez la carte, le seul moyen de paiement ouvert"]),
    ...(methods.includes("transfer") ? ["décochez le virement : il arrive avec la facture"] : []),
    ...(methods.includes("card") && payment.cardAccount === null
      ? ["choisissez le compte qui encaisse par carte"]
      : []),
  ];
}

function quoted(types: readonly TicketType[]): string {
  return types.map((type) => `« ${type.name.fr} »`).join(", ");
}

/** Tout ce qui empêche de publier ou de reprendre **maintenant**. */
export function missingToPublish(
  content: EventContent,
  conditions: PublicationConditions,
): readonly string[] {
  const { now, companyInService, venueInService, cardAccountsReady } = conditions;
  const { details, sessions } = content;
  return [
    ...(companyInService
      ? []
      : ["copiez l'événement dans une société en service, la sienne est archivée"]),
    ...missingContent(content),
    ...(details.venueId === null || venueInService
      ? []
      : ["choisissez un lieu en service, le sien est archivé"]),
    ...(sessions.length === 0 || sessions.some((session) => session.startsAt > now)
      ? []
      : ["ajoutez une séance à venir, elles ont toutes commencé"]),
    ...missingCardAccount(content, cardAccountsReady),
    ...(sellsPaid(content) ? conditions.sellerCannotInvoice : []),
    ...missingSalesTerms(content, conditions.salesTermsPublished),
  ];
}

function missingSalesTerms(content: EventContent, published: boolean): readonly string[] {
  return published || !sellsPaid(content)
    ? []
    : ["publiez les conditions générales de vente de la société, dans « Textes légaux »"];
}

function sellsPaid({ ticketTypes }: EventContent): boolean {
  return ticketTypes.some(({ priceCents }) => priceCents > 0);
}

/**
 * Ce qu'une écriture sur un événement **en ligne** doit lui laisser : le
 * contenu complet et, s'il vend, un compte qui encaisse et des CGV pour sa société — la
 * même règle qu'à la publication, relue au moment d'écrire. Sans quoi un tarif
 * gratuit passerait payant, ou la carte changerait de compte, sans que
 * personne ne relise `payment`. `null` : le geste ne touche ni aux prix ni au
 * paiement, rien n'est relu.
 */
export function missingToStayOnline(
  content: EventContent,
  readiness: SaleReadiness | null,
): readonly string[] {
  return [
    ...missingContent(content),
    ...(readiness === null
      ? []
      : [
          ...missingCardAccount(content, readiness.cardAccounts),
          ...missingSalesTerms(content, readiness.salesTermsPublished),
        ]),
  ];
}

/**
 * Le compte de carte choisi n'encaisse pas pour la société. Sans objet tant
 * que rien n'est payant, ou que la carte ou le compte manquent (dits par
 * {@link missingContent}).
 */
function missingCardAccount(
  { ticketTypes, payment }: EventContent,
  cardAccountsReady: CardAccountsReady,
): readonly string[] {
  const account = payment.cardAccount;
  const sellsByCard =
    ticketTypes.some(({ priceCents }) => priceCents > 0) &&
    payment.paymentMethods.includes("card") &&
    account !== null;
  return sellsByCard && !cardAccountsReady.includes(account)
    ? [unreadyAccount(account, cardAccountsReady)]
    : [];
}

/** Le compte coché n'encaisse pas pour cette société : dire lesquels le peuvent. */
function unreadyAccount(account: string, ready: readonly string[]): string {
  return ready.length === 0
    ? `faites rattacher un compte de carte prêt à la société : « ${account} » n'encaisse pas pour elle`
    : `choisissez un compte qui encaisse pour la société (${ready.map((name) => `« ${name} »`).join(", ")}) : « ${account} » ne l'est pas`;
}
