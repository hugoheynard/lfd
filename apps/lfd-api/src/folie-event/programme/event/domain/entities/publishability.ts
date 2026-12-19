import type { EventContent } from "./event-content.js";
import type { PaymentSettings } from "./event-payment.js";
import type { TicketType } from "./ticket-type-list.js";
import { resolveVatRate } from "./vat-resolution.js";

/** Ce que l'événement ne sait pas de lui-même, relu au moment de publier. */
export interface PublicationConditions {
  readonly now: Date;
  readonly companyInService: boolean;
  /** Sans objet tant qu'aucun lieu n'est choisi. */
  readonly venueInService: boolean;
  /**
   * Les comptes de carte prêts de la société, tels que `payment` les rend
   * (`PaymentMethodsOfEntity`) : rattachés à elle, secrets posés.
   */
  readonly cardAccountsReady: readonly string[];
}

/**
 * Ce qui manque au contenu pour être en ligne, chaque manque dit comme un geste
 * à faire. Vide : rien ne manque. Se vérifie à la publication, **et** à chaque
 * écriture ensuite : un tarif gratuit publié ne devient pas payant après coup.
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
 * vente payante n'est pas encore ouverte : la dernière ligne le dit toujours,
 * quand bien même tout le reste serait réglé. Que la société de l'événement
 * offre vraiment la carte se relit à la publication ({@link missingToPublish}).
 */
function missingToSell(paid: readonly TicketType[], payment: PaymentSettings): readonly string[] {
  const untaxed = paid.filter((type) => resolveVatRate(payment, type) === null);
  const { paymentMethods: methods } = payment;
  return [
    ...(untaxed.length === 0
      ? []
      : [`donnez un taux de TVA à l'événement, ou à ${quoted(untaxed)}`]),
    ...(methods.length === 0 ? ["cochez un moyen de paiement"] : []),
    ...(methods.includes("transfer")
      ? ["décochez le virement : il s'ouvrira avec la facture"]
      : []),
    ...(methods.includes("card") && payment.cardAccount === null
      ? ["choisissez le compte qui encaisse par carte"]
      : []),
    `mettez à 0 € ${quoted(paid)} (la vente payante n'est pas encore ouverte)`,
  ];
}

function quoted(types: readonly TicketType[]): string {
  return types.map((type) => `« ${type.name.fr} »`).join(", ");
}

/** Tout ce qui empêche de publier ou de reprendre **maintenant**. */
export function missingToPublish(
  content: EventContent,
  { now, companyInService, venueInService, cardAccountsReady }: PublicationConditions,
): readonly string[] {
  const { details, sessions } = content;
  const sellsByCard =
    content.ticketTypes.some(({ priceCents }) => priceCents > 0) &&
    content.payment.paymentMethods.includes("card") &&
    content.payment.cardAccount !== null;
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
    ...(sellsByCard && !cardAccountsReady.includes(content.payment.cardAccount ?? "")
      ? [unreadyAccount(content.payment.cardAccount ?? "", cardAccountsReady)]
      : []),
  ];
}

/** Le compte coché n'encaisse pas pour cette société : dire lesquels le peuvent. */
function unreadyAccount(account: string, ready: readonly string[]): string {
  return ready.length === 0
    ? `faites rattacher un compte de carte prêt à la société : « ${account} » n'encaisse pas pour elle`
    : `choisissez un compte qui encaisse pour la société (${ready.map((name) => `« ${name} »`).join(", ")}) : « ${account} » ne l'est pas`;
}
