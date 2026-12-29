import { z } from "zod";

import type { QuotedGiftView } from "./order-gift.view.js";
import type { OrderLinePricingTrace, PriceStepView, VolumeTierPriceView } from "./pricing.js";
import type { CardCollection } from "./card-collection.js";

import {
  billingAddressPayloadSchema,
  type BillingAddressPayload,
  deliveryContactSchema,
  type DeliveryContact,
  type FulfillmentWindow,
  fulfillmentWindowSchema,
} from "./address.js";
import type { CartAdjustment } from "./cart-adjustment.js";
import type { DiscountLabelView } from "./discount-label.js";
import type { OrderDiscountView } from "./order-discount.js";
import type { OrderFreeDeliveryView } from "./order-free-delivery.js";
import type { DeliveryVatMode } from "./order-delivery-vat.js";
import type { LateFeeAdjustment } from "./order-late-fee.js";
import type { SettlementRegime } from "./order-sheet.js";
import type { OrderCutoffStatus } from "./order-cutoff.js";
import { withoutAmounts } from "./customer-order-unpriced.js";
import { customerReadsAmounts, exposedHandoverToken } from "./order-settlement.values.js";
import { contentLocales, salesTermsDocuments } from "./platform-content.defaults.js";
import { societyConsentAnswerSchema } from "./marketing-consent.js";
import { budgetCommitmentPayloadSchema, type BudgetCommitmentView } from "./budget-commitment.js";
import { SALES_TERMS_REQUIRED_MESSAGE } from "./sales-terms-acceptance.values.js";

/**
 * Contrat de fil des **commandes** B2B.
 *
 * Le client n'envoie que ce qu'il **décide** : l'acheminement (coursier vers une
 * adresse, ou retrait au labo), une date souhaitée, une note, et des lignes
 * `{sku, quantité}`. Il n'envoie **jamais** de prix : le serveur les ré-résout
 * depuis le catalogue, et **déduit la zone** (donc le frais) du code postal de
 * l'adresse livrée. Les montants apparaissent donc seulement dans les vues de
 * **lecture**.
 *
 * **Zéro friction** : `companyId` est **optionnel**. Sans entreprise, la commande
 * appartient au client connecté et se règle par carte (`per_order`). Avec une
 * entreprise active à terme différé, elle est facturée hors ligne.
 */

/** Cycle de vie d'une commande (aligné sur l'enum Prisma `OrderStatus`). */
export const orderStatusSchema = z.enum([
  "draft",
  "placed",
  "confirmed",
  "in_production",
  /**
   * **La fabrication est finie**, la commande attend d'être retirée.
   *
   * C'est l'atelier qui l'écrit, en scannant le QR de colisage de sa fiche —
   * le geste qui existait déjà sur le papier (cocher les lignes) et qui n'avait
   * aucune contrepartie en base. Sans cet état, personne au comptoir ne sait si
   * un sac est prêt sans aller voir dans le fournil.
   */
  "ready",
  /**
   * **Un envoi est retiré, un reste ne l'est pas encore** (plan E7 reliquat,
   * choix 8) : réservé aux commandes au compte. Rien n'y est facturable ;
   * la commande passe `fulfilled` au dernier envoi retiré.
   */
  "partially_handed_over",
  "fulfilled",
  "cancelled",
  /**
   * **Le client n'est pas venu** : une commande à régler en boutique, jamais
   * retirée, déclarée au comptoir après la fin du créneau. Ni annulée, ni
   * remise ; terminale. Réservée au lieu de règlement `shop_till` (CHECK).
   */
  "no_show",
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

/**
 * État du **règlement** d'une commande (aligné sur l'enum Prisma `PaymentStatus`).
 * Découplé de {@link OrderStatus} (l'avancement de production). `not_required` =
 * facturée sur terme (net60/90/mensuel) ; `pending` = carte en attente
 * (`per_order`) ; `paid` = encaissée ; `failed`/`refunded` = échec / remboursée.
 */
export const paymentStatusSchema = z.enum([
  "not_required",
  "pending",
  "paid",
  "failed",
  "refunded",
]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

/**
 * Mode d'**acheminement** d'une commande (aligné sur l'enum Prisma
 * `FulfillmentMethod`). `delivery` = **coursier** vers une zone + adresse libre ;
 * `pickup` = **retrait** au point de retrait (labo).
 */
export const fulfillmentMethodSchema = z.enum(["delivery", "pickup"]);
export type FulfillmentMethod = z.infer<typeof fulfillmentMethodSchema>;

/**
 * **La quantité d'une ligne**, et la seule définition qu'il en existe.
 *
 * 🔴 Elle n'avait **pas de borne haute** : `positive()` accepte 2 000 000. Une
 * ligne pareille passait les portes, entrait en base, partait au plan de
 * production et comptait au chiffre d'affaires. Une faute de frappe, un script,
 * un zéro de trop sur un écran tactile — et personne ne le voyait avant le
 * fournil.
 *
 * `10 000` borne ce qu'un **panier** peut demander : au-delà, une quantité
 * absurde est refusée à la frontière plutôt que constatée au four.
 *
 * ⚠️ **Ce paragraphe a justifié la borne par « le plus gros client de la maison
 * prend quelques centaines de pièces par ligne : elle ne refusera jamais une
 * commande réelle ». C'est faux, et un document extérieur l'a montré le
 * 2026-09-09** : un devis de saison réel porte 101 380 baguettes sur une seule
 * ligne, et quatre de ses quarante-quatre lignes — 43,6 % du montant — passent
 * la borne. Aucun de nos tests ne pouvait le voir : ils sont tous écrits par
 * quelqu'un qui connaissait la borne.
 *
 * Bornée **au contrat**, donc sur les trois portes qui écrivent ou encaissent —
 * commande client, commande staff, panier de boutique. Le **devis** en est
 * sorti le même jour : il n'écrit rien, et un engagement de saison n'est pas un
 * panier (cf. {@link quoteQuantitySchema}).
 */
export const MAX_LINE_QUANTITY = 10_000;

/**
 * **Le nombre de lignes** qu'une commande peut porter.
 *
 * Même raisonnement, et la même valeur que celle que `POST /shop/quote` se
 * donnait déjà de son côté : un panier plus long que le catalogue n'est pas une
 * commande. La boutique était bornée, la commande ne l'était pas — c'est-à-dire
 * que la porte protégée était l'estimation, et la porte ouverte l'écriture.
 */
export const MAX_ORDER_LINES = 100;

/**
 * La longueur d'une note de commande, saisie au panier de la boutique comme au
 * back-office. Assez pour « sonner deux fois, la porte du fond, tranché fin »,
 * assez court pour tenir sur la feuille de tournée. La route publique de la
 * boutique la reçoit d'un inconnu : sans borne, n'importe quel texte entrerait
 * en base et sur les documents.
 */
export const ORDER_NOTE_MAX_LENGTH = 1000;

/**
 * **L'unité d'une ligne** (`documentation/pricing/vente-au-poids.md`, §2) :
 * `piece` — la quantité compte des pièces —, ou `weight` — elle compte des
 * GRAMMES, et le prix s'entend au kilo. La quantité reste un entier dans les
 * deux cas : 1,25 kg s'écrit `{ quantity: 1250, saleUnit: "weight" }`.
 */
export const orderSaleUnitSchema = z.enum(["piece", "weight"]);
export type OrderSaleUnit = z.infer<typeof orderSaleUnitSchema>;

/**
 * **La garde d'une ligne au poids** : une tonne, en grammes.
 *
 * Ce n'est PAS une limite métier — Hugo, 2026-10-28 : « pas de limite » —, mais
 * une garde contre la faute de frappe (un zéro de trop). Tenue par le domaine
 * de la commande, qui la dit en kilogrammes ; écrite ici parce que la boutique
 * et le back-office la lisent pour borner leur saisie.
 */
export const MAX_LINE_WEIGHT_GRAMS = 1_000_000;

/** Une ligne ne porte pas plus de choix d'options que ça — une garde de forme, pas une règle. */
export const MAX_LINE_OPTION_CHOICES = 20;

/**
 * La quantité d'une ligne, **dans son unité** : un entier positif, borné à la
 * plus large des deux gardes. La borne propre à l'unité se juge sur la ligne
 * ({@link orderLineInputSchema}), le pas et le minimum d'un article au poids au
 * domaine, contre l'article.
 */
export const orderQuantitySchema = z
  .number()
  .int()
  .positive("quantité ≥ 1")
  .max(MAX_LINE_WEIGHT_GRAMS, `quantité ≤ ${String(MAX_LINE_WEIGHT_GRAMS)}`);

/**
 * La borne d'une ligne à la pièce, {@link MAX_LINE_QUANTITY} — le message
 * d'avant le poids, inchangé. Une ligne au poids passe : sa garde, son pas et
 * son minimum se jugent au domaine contre l'article.
 */
function refinePieceBound(
  line: { readonly quantity: number; readonly saleUnit?: OrderSaleUnit | undefined },
  context: z.RefinementCtx,
): void {
  if ((line.saleUnit ?? "piece") === "piece" && line.quantity > MAX_LINE_QUANTITY) {
    context.addIssue({
      code: "custom",
      path: ["quantity"],
      message: `quantité ≤ ${String(MAX_LINE_QUANTITY)}`,
    });
  }
}

/**
 * Une ligne demandée : un SKU, une quantité entière positive et bornée, et
 * l'unité dans laquelle elle se compte.
 *
 * `saleUnit` absent = `piece`, ce que disait toute ligne avant la vente au
 * poids. Ce n'est pas une correction : une ligne sans unité qui vise un
 * article au poids est REFUSÉE au domaine (unité discordante), jamais relue
 * en grammes.
 */
export const orderLineInputSchema = z
  .object({
    sku: z.string().trim().min(1, "sku requis"),
    quantity: orderQuantitySchema,
    saleUnit: orderSaleUnitSchema.optional(),
    /**
     * **Les options choisies** (« dont 2 tranchés »,
     * `documentation/catalogue/plan-options-de-commande.md`, § 3.3) : par
     * groupe et par choix, combien d'unités de la ligne les portent. Le reste
     * de la ligne est « sans ». Absent = aucune option — ce qu'envoie tout
     * écran d'avant elles. Nommé `optionChoices` parce que `options` désigne
     * déjà les axes d'une déclinaison.
     *
     * La forme seule se juge ici ; le groupe actif sur le SKU, la clientèle
     * du choix, la somme d'un groupe et la règle du poids se jugent au
     * domaine, contre l'article.
     */
    optionChoices: z
      .array(
        z.object({
          group: z.string().trim().min(1, "groupe d'options requis"),
          choice: z.string().trim().min(1, "choix d'option requis"),
          quantity: z.number().int(),
        }),
      )
      .max(MAX_LINE_OPTION_CHOICES)
      .optional(),
  })
  .superRefine(refinePieceBound);
export type OrderLineInput = z.infer<typeof orderLineInputSchema>;

/** L'unité d'une ligne reçue — `piece` quand elle ne la dit pas (cf. {@link orderLineInputSchema}). */
export function saleUnitOfLine(line: {
  readonly saleUnit?: OrderSaleUnit | undefined;
}): OrderSaleUnit {
  return line.saleUnit ?? "piece";
}

/**
 * **La quantité d'un DEVIS — sans borne commerciale.**
 *
 * Un devis n'est pas un panier : il n'écrit rien, n'encaisse rien, ne part pas
 * au fournil. Il chiffre un engagement, et un engagement de saison se compte en
 * dizaines de milliers de pièces. {@link MAX_LINE_QUANTITY} refusait un
 * document parfaitement ordinaire — c'est le constat qui a séparé les deux
 * portes le 2026-09-09.
 *
 * 🔴 **`.safe()` n'est PAS une borne de quantité**, et il ne faut pas le lire
 * comme le retour du plafond par la fenêtre. C'est la limite de ce qu'un entier
 * *est* ici : `z.number().int()` accepte `1e308`, qui est un entier au sens de
 * `Number.isInteger` et un flottant au sens de l'addition. Sans `.safe()`, un
 * total faux sortirait **sans qu'aucune erreur ne soit levée** — le pire des
 * deux mondes, puisque c'est un chiffre plausible.
 *
 * Le nombre de LIGNES reste, lui, à {@link MAX_ORDER_LINES}. Une mercuriale en
 * accepte trois cents, donc la question se posera ; elle ne s'est pas encore
 * posée, et l'ouvrir sans cas réel serait deviner.
 */
export const quoteQuantitySchema = z.number().int().positive("quantité ≥ 1").safe();

/** Une ligne de devis : un SKU, et une quantité que seul l'entier borne. */
export const quoteLineInputSchema = z.object({
  sku: z.string().trim().min(1, "sku requis"),
  quantity: quoteQuantitySchema,
  /** Absent = `piece` ; une unité discordante avec l'article est refusée au domaine. */
  saleUnit: orderSaleUnitSchema.optional(),
});
export type QuoteLineInput = z.infer<typeof quoteLineInputSchema>;

/**
 * **Ce que dit un panier**, indépendamment de qui l'envoie : l'acheminement, la
 * date souhaitée, la note et les lignes.
 *
 * **Une commande dit toujours QUAND et OÙ.** `requestedDeliveryDate` est une
 * date ISO (`YYYY-MM-DD`) obligatoire, et l'acheminement est complet : en
 * **coursier** l'adresse livrée est fournie (carnet ou saisie à la volée), en
 * **retrait** le point est choisi. Les deux étaient facultatifs, et le résultat
 * était une commande que la production ne voyait pas : sans date elle n'entre
 * dans aucune journée de fabrication, et un point implicite se découvre au
 * comptoir. Un défaut serveur silencieux fait porter au labo une décision que
 * personne n'a prise.
 *
 * Les lignes sont non vides et dédupliquées par SKU côté client (le serveur
 * refuse un panier vide de toute façon).
 *
 * **La zone n'est pas envoyée** : elle se **déduit** du code postal de l'adresse
 * livrée (`resolveForPostalCode` — code exact ou préfixe de secteur, le plus long
 * gagne). La laisser au client rendait le frais négociable : il suffisait
 * d'annoncer la zone la moins chère avec une adresse ailleurs. Un secteur est une
 * propriété de l'adresse, pas une option de commande.
 *
 * Extrait pour que la surface staff (`admin-order.ts`) décrive le même panier
 * sans le redéclarer. Deux copies de cette forme dériveraient — et la seconde
 * serait celle du back-office, donc celle qu'on teste le moins.
 */
export const orderContentShape = {
  /** Mode d'acheminement. Défaut `pickup` (aucun extra requis). */
  fulfillmentMethod: fulfillmentMethodSchema.default("pickup"),
  /** Adresse livrée (coursier) — requise si `delivery` ; sa zone est déduite. */
  deliveryAddress: billingAddressPayloadSchema.nullable().default(null),
  /**
   * L'adresse **du carnet** dont elle provient, quand elle en vient. `null` =
   * dictée à la volée.
   *
   * Le snapshot postal ne suffit pas : les consignes du site (contact, exigence
   * de signature, créneau) vivent sur la ligne du carnet, et sans son identité
   * le serveur ne peut pas savoir de quel réglage la commande s'écarte. La
   * retrouver en comparant les champs postaux serait deviner.
   */
  deliveryAddressId: z.string().trim().nullable().default(null),
  /** Point de retrait — requis si `pickup`, ignoré sinon. */
  pickupAddressId: z.string().trim().nullable().default(null),
  /** Jour de retrait/livraison. **Obligatoire** : c'est la journée de production. */
  requestedDeliveryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u, "date de retrait/livraison requise (AAAA-MM-JJ)"),
  /**
   * La **tranche horaire demandée** — en retrait comme en livraison, c'est la
   * même forme et le même engagement : on s'y tient.
   *
   * En retrait, elle doit tenir dans l'une des fenêtres d'ouverture du point
   * (pro ou public) ; le serveur refuse sinon, parce qu'accepter une heure de
   * porte close est une promesse qu'on ne peut pas tenir.
   *
   * `null` = aucune tranche demandée. L'écran propose celle du réglage, mais un
   * client peut n'en vouloir aucune.
   */
  requestedWindow: fulfillmentWindowSchema.nullable().optional(),
  /**
   * Qui recevra, et faut-il une signature. Les deux **valeurs résolues** telles
   * que l'écran les montre — pas des drapeaux d'override.
   *
   * La provenance n'est pas envoyée : le serveur la **déduit** en comparant au
   * réglage. Un client qui envoie exactement le défaut n'a rien décidé, et un
   * champ « j'ai modifié » séparé de la valeur finirait par la contredire.
   *
   * **Absent ≠ `null`.** Absent = « je ne me prononce pas », et le serveur
   * applique le réglage du client. `null` = « explicitement aucun », donc un
   * override si le réglage en proposait un. Sans cette distinction, un écran qui
   * ignore encore le champ effacerait le contact d'un compte qui en a un — et le
   * bon de livraison partirait en tournée en disant « aucun contact ».
   */
  deliveryContact: deliveryContactSchema.nullable().optional(),
  signatureRequired: z.boolean().optional(),
  note: z
    .string()
    .max(ORDER_NOTE_MAX_LENGTH, `note : ${String(ORDER_NOTE_MAX_LENGTH)} caractères au plus`)
    .default(""),
  // Bornée comme la boutique l'est déjà (100) : un panier plus long qu'un
  // catalogue n'est pas une commande, c'est un accident ou une charge.
  lines: z.array(orderLineInputSchema).min(1, "au moins une ligne").max(MAX_ORDER_LINES),
} as const;

/**
 * Le coursier exige une adresse. Prédicat partagé par les deux surfaces : la
 * règle ne dépend pas de qui saisit.
 */
export function hasAddressWhenDelivered(content: {
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly deliveryAddress: BillingAddressPayload | null;
}): boolean {
  return content.fulfillmentMethod !== "delivery" || content.deliveryAddress !== null;
}

/**
 * D'où vient une valeur d'acheminement portée par la commande.
 *
 * `default` = reprise telle quelle du réglage du client (adresse) ou du point de
 * retrait ; `override` = quelqu'un l'a changée POUR cette commande.
 *
 * Ce n'est pas de la décoration. Un réglage est un **préremplissage**, jamais une
 * contrainte : tout est modifiable à la commande. Ce qu'on doit pouvoir dire
 * ensuite, c'est si la valeur a été **subie ou choisie** — le fournil et le
 * livreur ne traitent pas de la même façon « le client a toujours ça » et « le
 * client a demandé ça aujourd'hui ». D'où une provenance par champ, et non un
 * drapeau global sur la commande.
 */
export const fulfillmentSourceSchema = z.enum(["default", "override"]);
export type FulfillmentSource = z.infer<typeof fulfillmentSourceSchema>;

/**
 * Une valeur d'acheminement **figée sur la commande**, avec sa provenance.
 *
 * Figée comme les prix, et pour la même raison : le contact d'une adresse, ses
 * horaires ou son exigence de signature peuvent changer demain. Aller les
 * relire au moment d'imprimer ferait dire à un bon déjà sorti autre chose que
 * le papier qui est au fournil. Ce qui bouge ensuite passe par une
 * **révision** de la commande, qui refige ces valeurs à son tour et garde la
 * version d'avant en historique (`documentation/commandes/modification/modifier-une-commande.md`).
 */
export interface FulfillmentDecision<T> {
  readonly value: T;
  readonly source: FulfillmentSource;
}

/**
 * Le retrait exige un point. Symétrique du prédicat ci-dessus, et pour la même
 * raison : l'acheminement d'une commande se décide à la commande.
 *
 * Le serveur savait retomber sur le point marqué par défaut. C'était commode et
 * faux : il y a plusieurs points de retrait, et « celui par défaut » est un
 * réglage d'aujourd'hui qui peut changer entre la commande et le retrait. Le
 * client choisit — l'écran peut très bien lui présenter le défaut coché.
 */
export function hasPickupPointWhenPickedUp(content: {
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly pickupAddressId: string | null;
}): boolean {
  return content.fulfillmentMethod !== "pickup" || content.pickupAddressId !== null;
}

/** Le message et le chemin du refus ci-dessus — écrits une fois (cf. `deliveryAddressIssue`). */
export function pickupPointIssue(): { message: string; path: PropertyKey[] } {
  return { message: "point de retrait requis", path: ["pickupAddressId"] };
}

/**
 * Le message et le chemin du refus ci-dessus — écrits une fois.
 *
 * Une **fonction** et non une constante : Zod veut un `path` mutable, et deux
 * schémas partageant le même tableau partageraient un objet qu'il se réserve le
 * droit de toucher.
 */
export function deliveryAddressIssue(): { message: string; path: PropertyKey[] } {
  return { message: "adresse de livraison requise", path: ["deliveryAddress"] };
}

/**
 * Charge de passation d'une commande **par le client lui-même**. `companyId` est
 * **optionnel** : `null` = commande personnelle (le client connecté). La surface
 * staff, elle, exige une société — cf. `admin-order.ts`.
 */
/**
 * **La clé qui fait qu'un double clic ne passe qu'une commande.**
 *
 * 🔴 `POST /orders` n'avait ni clé d'idempotence, ni clé naturelle, ni
 * déduplication : un double clic, un rejeu réseau ou un retour arrière du
 * navigateur créait deux commandes ET deux intentions Stripe.
 *
 * Elle vit dans le CORPS et non dans un en-tête, et le choix est le cœur du
 * dispositif : au contrat, un appel sans clé est **inexprimable** — le
 * compilateur refuse le front, Zod refuse la frontière. Un en-tête facultatif
 * n'aurait protégé que les appelants qui y pensent, et un en-tête vide aurait
 * posé une clé `""` bloquant à jamais la deuxième commande de ce client.
 *
 * `uuid()` la borne par son type. Un index btree refuse une entrée au-delà de
 * 2704 octets ; un en-tête HTTP libre en accepte seize mille.
 *
 * Cf. `documentation/commandes/passation/architecture-idempotence-de-passation.md`.
 */
export const idempotencyKeySchema = z.string().uuid("clé d'idempotence attendue (UUID)");

/**
 * **Le total que le client a vu** (TTC, en centimes) au moment de valider —
 * plan `documentation/pricing/centime-et-tva/le-prix-d-un-panier.md`, lot T2.
 *
 * La passation recompose le panier aux prix et règles de l'instant ; si son
 * TTC diffère de celui-ci, elle refuse (409 `orders.total_changed`) sans rien
 * écrire, plutôt que d'engager le client sur un montant qu'il n'a pas vu.
 *
 * OBLIGATOIRE depuis le lot T3 (décision de Hugo du 2026-11-03, pré-release) :
 * un corps sans lui est refusé (400) — un front resté en cache se fait
 * refuser jusqu'à son rechargement.
 * Il n'entre PAS dans l'empreinte d'idempotence — un renvoi avec le nouveau
 * total sous la même clé est la même demande.
 */
export const expectedTotalCentsSchema = z
  .number("total attendu : un nombre de centimes")
  .int("total attendu : un nombre entier de centimes")
  .nonnegative("total attendu : jamais négatif");

// Le code du refus vit sans zod, pour la boutique (`seen-total.values.ts`).
export { ORDER_TOTAL_CHANGED } from "./seen-total.values.js";

/** Borne d'un identifiant d'offre — un ULID en fait 26. */
const GIFT_OFFER_ID_MAX_LENGTH = 64;

/**
 * **Le cadeau que le client a vu** en validant (identifiant de l'offre, lu sur
 * `GET /shop/gifts`) — `documentation/promotions/plan-cadeaux-de-commande.md`, C6.
 *
 * Plus disponible, la passation refuse (409 `orders.gift_exhausted`) sans rien
 * écrire. FACULTATIF : absent, un cadeau disponible s'ajoute quand même. Il
 * n'entre PAS dans l'empreinte d'idempotence — le renvoi sans lui, après le
 * refus, est la même demande.
 */
export const expectedGiftOfferIdSchema = z
  .string("cadeau attendu : un identifiant d'offre")
  .trim()
  .min(1, "cadeau attendu : un identifiant d'offre")
  .max(GIFT_OFFER_ID_MAX_LENGTH, "cadeau attendu : un identifiant d'offre");

/**
 * **Le nombre de pièces offertes que le client a vu**, avec
 * {@link expectedGiftOfferIdSchema} : une offre au maximum de cadeaux presque
 * atteint en donnerait moins (C4 bis), et la passation refuse alors (409) plutôt
 * que de le taire. Sans l'offre attendue, il est ignoré.
 */
export const expectedGiftQuantitySchema = z
  .number("cadeaux attendus : un nombre")
  .int("cadeaux attendus : un nombre entier")
  .positive("cadeaux attendus : au moins un");

/**
 * **Comment le client veut régler.**
 *
 * - `card` — tout de suite, par carte. **Toujours possible**, y compris pour une
 *   société à qui le mensuel a été accordé : payer comptant avec son propre
 *   tarif est un droit, pas une exception.
 * - `account` — au compte, facturé au terme. **Refusé** si aucun crédit n'a été
 *   accordé à la société : le crédit se négocie, il ne se demande pas au panier.
 * - **absent** — le serveur décide comme il l'a toujours fait : au compte si les
 *   termes sont accordés, par carte sinon. C'est ce que fait le back-office, qui
 *   n'a pas de client devant l'écran pour choisir.
 *
 * Le champ est donc **additif** : une commande qui ne le porte pas se comporte
 * exactement comme avant.
 */
export const orderSettlementSchema = z.enum(["card", "account"]);
export type OrderSettlement = z.infer<typeof orderSettlementSchema>;

/**
 * **La langue d'interface du client au moment où il commande** (lot A3,
 * `documentation/recommandation-produit/plan-audiences.md`, Q3 tranchée par
 * Hugo le 2026-10-18) — une des trois langues de la vitrine.
 *
 * FACULTATIVE, et l'absence a un sens : la commande ne la porte pas (`NULL` en
 * base), rien ne la devine. La saisie du staff n'a pas ce champ : la langue
 * d'un écran du back-office ne dit rien du client.
 */
export const orderLocaleSchema = z.enum(contentLocales, "langue de commande inconnue");

/**
 * **Les CGV cochées au panier** — cf. `AcceptedSalesTerms`
 * (`sales-terms-acceptance.values.ts`).
 *
 * REQUIS et nullable, et la nuance est le dispositif : un corps qui ne porte
 * pas le champ n'a pas coché (400, ce message) ; `null` dit qu'il n'y avait
 * rien à cocher, et le serveur le refuse (409) si une révision est en vigueur.
 * La saisie du staff ne le porte pas : le client n'est pas devant l'écran.
 */
export const acceptedSalesTermsSchema = z
  .object(
    {
      key: z.enum(salesTermsDocuments, SALES_TERMS_REQUIRED_MESSAGE),
      revision: z.number(SALES_TERMS_REQUIRED_MESSAGE).int().positive(),
    },
    SALES_TERMS_REQUIRED_MESSAGE,
  )
  .nullable();

/**
 * 🔴 **Aucun `companyId` ici, et c'est le point.**
 *
 * La société pour laquelle la commande est passée est **résolue au serveur**, à
 * partir des rattachements du demandeur (cf. `resolve-company.ts`). Un client ne
 * peut donc pas en nommer une autre : ce n'est pas refusé, c'est
 * **inexprimable** — le cran au-dessus dans la hiérarchie des garde-fous.
 *
 * Le staff, lui, commande POUR un client : il a sa propre surface et son propre
 * contrat (`adminPlaceOrderPayloadSchema`), où la société et l'acheteur sont
 * explicites parce qu'ils sont le sujet du geste.
 */
export const placeOrderPayloadSchema = z
  .object({
    /** Le règlement choisi, ou `null` = le serveur décide. Cf. {@link orderSettlementSchema}. */
    settlement: orderSettlementSchema.nullable().default(null),
    idempotencyKey: idempotencyKeySchema,
    /**
     * Le **bon de fidélité** à utiliser, ou absent (plan des points, lot C).
     * Seulement pour une commande personnelle : le serveur le refuse sur une
     * commande de société. Ni la commande invitée, ni la saisie du staff ne
     * portent ce champ.
     */
    voucherId: z.string().min(1).optional(),
    /** La langue de la boutique à la passation, ou absente. Cf. {@link orderLocaleSchema}. */
    locale: orderLocaleSchema.optional(),
    /** Les CGV cochées au panier. Cf. {@link acceptedSalesTermsSchema}. */
    salesTerms: acceptedSalesTermsSchema,
    /** Le TTC vu au panier. Cf. {@link expectedTotalCentsSchema}. */
    expectedTotalCents: expectedTotalCentsSchema,
    /** Le cadeau vu au panier, ou absent. Cf. {@link expectedGiftOfferIdSchema}. */
    expectedGiftOfferId: expectedGiftOfferIdSchema.optional(),
    /** Le nombre de pièces offertes vu au panier. Cf. {@link expectedGiftQuantitySchema}. */
    expectedGiftQuantity: expectedGiftQuantitySchema.optional(),
    /**
     * La case « recevoir les offres » de la société qui vend (plan de
     * désinscription, C2), montrée seulement si `GET /me/marketing` la dit
     * `askable`. Hors de l'empreinte d'idempotence (règle 21).
     */
    marketingConsent: societyConsentAnswerSchema.optional(),
    /**
     * L'engagement budgétaire d'un organisme public (BT-13, BT-10), ou absent.
     * Exigé quand la fiche Chorus du payeur l'exige ; refusé pour un payeur
     * privé. Cf. `budgetCommitmentPayloadSchema`.
     */
    budgetCommitment: budgetCommitmentPayloadSchema.optional(),
    /**
     * La référence de commande donnée par le client (son bon de commande), ou
     * absente. Le serveur la refuse quand la société qui commande ne donne
     * pas de référence (réglage décoché) ; vide, elle est ignorée. Hors de
     * l'empreinte d'idempotence, comme la note. Cf.
     * `correctExternalOrderNumberPayloadSchema`.
     */
    externalOrderNumber: z.string("référence de commande : un texte").optional(),
    /**
     * « Facturer cette commande à part », ou absent. Demande `settlement:
     * "account"` écrit avec lui, et le choix ouvert pour le payeur
     * (`GET /me/separate-invoice`). Hors de l'empreinte d'idempotence : la
     * réponse dit ce que la commande porte.
     */
    separateInvoice: z.boolean("facturer à part : oui ou non").optional(),
    ...orderContentShape,
  })
  .refine(hasAddressWhenDelivered, deliveryAddressIssue())
  .refine(hasPickupPointWhenPickedUp, pickupPointIssue());
export type PlaceOrderPayload = z.infer<typeof placeOrderPayloadSchema>;

/**
 * **D'où vient** une commande — dérivé au serveur, jamais envoyé.
 *
 * Ce n'est pas une nature de commande, c'est une porte d'entrée : les lignes,
 * les prix, la TVA et le retrait sont les mêmes dans les trois cas. En faire une
 * union discriminée aurait obligé chaque lecteur à narrower pour n'apprendre
 * rien, et aurait fait descendre jusqu'à l'app client une distinction qui ne la
 * concerne pas.
 *
 * - `self_service` — le client l'a passée lui-même ;
 * - `back_office` — un membre de l'équipe l'a saisie pour lui (au téléphone,
 *   en clientèle) ;
 * - `recurring` — un panier récurrent l'a produite.
 *
 * Les deux colonnes qui le produisent (`placed_by_staff_id`, `from_subscription_id`)
 * restent la source de vérité : `origin` est un mot pour l'écran, pas un
 * troisième endroit où l'information vivrait.
 */
export const orderOriginSchema = z.enum(["self_service", "back_office", "recurring"]);
export type OrderOrigin = z.infer<typeof orderOriginSchema>;

/** Libellés d'écran — le code parle anglais, l'interface parle français. */
export const ORDER_ORIGIN_LABELS: Readonly<Record<OrderOrigin, string>> = {
  self_service: "Passée par le client",
  back_office: "Saisie par l'équipe",
  recurring: "Panier récurrent",
};

// ─── Vues de LECTURE ─────────────────────────────────────────────────────────

/** Une ligne (SKU + quantité) figurant dans un écart vis-à-vis d'un gabarit récurrent. */
const recurringDeltaLineSchema = z.object({
  sku: z.string(),
  quantity: z.number().int().nonnegative(),
});
export type RecurringDeltaLine = z.infer<typeof recurringDeltaLineSchema>;

/**
 * Écart d'une commande **issue d'un panier récurrent** vis-à-vis de son gabarit :
 * `added` = lignes ajoutées pour cette échéance (pill « + »), `removed` = lignes
 * retirées (pill « − »). Absent tant qu'aucune commande n'est produite par un
 * abonnement (le planificateur les stampera).
 */
export const recurringDeltasSchema = z.object({
  added: z.array(recurringDeltaLineSchema),
  removed: z.array(recurringDeltaLineSchema),
});
export type RecurringDeltas = z.infer<typeof recurringDeltasSchema>;

/** Une ligne de commande, telle que renvoyée (montants en centimes, snapshots). */
export interface OrderLineView {
  readonly sku: string;
  readonly productName: string;
  /** HT en millicentimes : le prix d'une pièce, ou d'UN KILO si `saleUnit = weight`. */
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  /** Des pièces, ou des grammes si `saleUnit = weight`. */
  readonly quantity: number;
  /** L'unité de la quantité, figée à la passation (`vente-au-poids.md`). */
  readonly saleUnit: OrderSaleUnit;
  readonly lineTotalCents: number;
  /**
   * Le prix d'UNE pièce **taxe comprise**, en centimes — **scellé** à la
   * passation, jamais dérivé ensuite (R3, 2026-09-21).
   *
   * `null` dit deux choses, et les deux se rendent en hors taxe : la commande
   * est **professionnelle** — un pro récupère la taxe et ne lit que le hors
   * taxe —, ou elle est **antérieure à R3**. Aucune reprise de données ne
   * comble ce `null` : un bon de commande est archivé sous une clé qui ne bouge
   * pas, et le remplir changerait le rendu d'une pièce déjà remise au client.
   */
  readonly unitPriceTtcCents: number | null;
  /** Le total de la ligne taxe comprise — `null` aux mêmes deux conditions. */
  readonly lineTotalTtcCents: number | null;
  /**
   * **Pourquoi ce prix** — la trace figée à la passation.
   *
   * `null` sur une commande passée avant que la trace n'existe. L'écran doit
   * alors se taire plutôt qu'afficher « aucune altération » : ce serait
   * affirmer une chose qu'on ne sait pas, sur les seules commandes qu'on ne
   * peut plus vérifier.
   */
  readonly pricing: OrderLinePricingTrace | null;
  /**
   * **Ce qui était déclaré** au moment de commander.
   *
   * `null` sur une commande passée avant que ce champ n'existe. L'écran doit
   * alors se taire — écrire « sans allergène » sur une ignorance serait
   * l'affirmation la plus dangereuse que ce dépôt puisse produire.
   */
  readonly allergens: OrderLineAllergens | null;
  /**
   * `false` quand la remise de retrait ne couvrait pas cette ligne — **figé à
   * la passation** (`order_lines.pickup_discount_eligible`), jamais relu sur
   * la règle du jour. Absent quand elle était couverte, et sur toute commande
   * d'avant le drapeau, qui l'étaient toutes.
   */
  readonly pickupDiscountEligible?: false;
  /**
   * **Les options figées** de la ligne (« dont 2 tranchés »,
   * `plan-options-de-commande.md`, § 3.3), avec les libellés du groupe et du
   * choix tels qu'ils étaient à la passation. Absent = aucune option, ce
   * qu'est toute commande d'avant elles.
   */
  readonly optionChoices?: readonly OrderLineOptionChoiceView[];
  /**
   * **Une ligne offerte**, ajoutée par une offre cadeau : à 0 €, dans aucun
   * total ni taux (`plan-cadeaux-de-commande.md`, C3). Le serveur la recalcule
   * à chaque modification ; ce qu'un écran en renvoie est ignoré. Absent sinon.
   */
  readonly gift?: true;
}

/** Un cadeau, tel que la commande le garde : ce que le client reçoit sans le payer. */
export interface OrderGiftView extends QuotedGiftView {
  readonly vatRate: number;
  /** Ce qui était déclaré au moment de commander — cf. {@link OrderLineView.allergens}. */
  readonly allergens: OrderLineAllergens | null;
}

/** Une option figée d'une ligne : son groupe, son choix, leurs libellés d'alors, et combien. */
export interface OrderLineOptionChoiceView {
  readonly group: string;
  readonly groupName: string;
  readonly choice: string;
  readonly choiceLabel: string;
  /** Des pièces — ou, au poids, les grammes de toute la ligne. */
  readonly quantity: number;
}

/** Une mention d'étiquette telle qu'elle a été **dite au client**, ce jour-là. */
export interface OrderLineAllergenLabel {
  readonly category: string;
  readonly label: string;
}

/**
 * Les allergènes **figés sur la ligne**, comme le prix l'est déjà.
 *
 * ## Pourquoi les figer
 *
 * Une commande fige le prix, le taux, le nom et toute la trace de résolution.
 * Les allergènes n'étaient figés **nulle part** : un client commandait une
 * brioche déclarée sans fruits à coque, une livraison suivante corrigeait la
 * déclaration, et plus rien ne disait sous quelle déclaration la commande avait
 * été passée. Sur réclamation, six mois plus tard, la réponse était un blanc.
 *
 * Ça ne protège personne — la brioche est ce qu'elle est, et la commande est
 * partie. Ça rend la commande **interprétable après coup**, ce que rien ne
 * permettait.
 *
 * ## Pourquoi les codes ET les libellés
 *
 * La traduction n'est pas stable dans le temps : un libellé se corrige, et un
 * code sans obligation UE disparaît de la projection sans bruit. Ne figer que
 * les codes reviendrait à relire une commande de 2026 avec le référentiel de
 * 2029. Les codes disent **ce qui est vrai**, les libellés **ce qui a été dit**.
 */
/**
 * Le schéma qui relit ce qui a été écrit.
 *
 * Il existe parce que ce champ est un `jsonb` : écrit par une version du code,
 * relu par une autre des mois plus tard. Zod est la seule barrière entre les
 * deux — et sur ce champ-là, une forme inattendue doit rendre `null`
 * (« on ne sait pas »), jamais une liste vide qui affirmerait « aucun
 * allergène ».
 */
export const orderLineAllergensSchema = z.object({
  codes: z.array(z.string().min(1)).nullable(),
  labels: z.array(z.object({ category: z.string().min(1), label: z.string().min(1) })).nullable(),
  incomplete: z.boolean(),
});

export interface OrderLineAllergens {
  /**
   * Les codes GS1 déclarés. **Trois états**, tous significatifs : `null` =
   * aucune fiche réglementaire, `[]` = fiche déclarée sans allergène, une liste
   * = les codes.
   *
   * Les deux premiers ne se confondent pas : l'un est un silence, l'autre une
   * affirmation qu'un client a le droit de lire.
   */
  readonly codes: readonly string[] | null;
  /** Les mentions projetées à l'époque. `null` suit `codes`. */
  readonly labels: readonly OrderLineAllergenLabel[] | null;
  /**
   * Une mention a-t-elle pu être amputée ?
   *
   * Compte autant que les libellés : un code inconnu ou sans obligation UE
   * disparaît de la projection sans bruit, et une liste vide qui se tait
   * s'affiche « sans allergène ».
   */
  readonly incomplete: boolean;
}

/**
 * L'acheminement **convenu** d'une commande — figé, avec la provenance de chaque
 * valeur (cf. {@link FulfillmentDecision}).
 *
 * `window` peut être `null` : aucune tranche demandée. `contact` aussi : une
 * commande retirée n'a personne à appeler, et une livraison peut partir sans
 * contact — la fiche le dit alors en toutes lettres.
 */
export interface OrderFulfillment {
  readonly window: FulfillmentDecision<FulfillmentWindow | null>;
  readonly contact: FulfillmentDecision<DeliveryContact | null>;
  readonly signatureRequired: FulfillmentDecision<boolean>;
  /**
   * La note de l'adresse du carnet (« sonner au 2 »), recopiée à la passation
   * pour que les papiers de CETTE commande restent les mêmes d'un tirage à
   * l'autre. Sans provenance : personne ne la choisit en commandant.
   * Facultative : une commande passée avant qu'on la fige ne la porte pas, et
   * se relit sans elle. `""` = l'adresse n'en a pas.
   */
  readonly addressNote?: string | undefined;
  /**
   * La procédure de livraison de l'adresse, figée au même instant, dans
   * l'ordre des étapes — le texte seulement : le papier n'imprime pas les
   * photos. Facultative pour la même raison que {@link addressNote}.
   */
  readonly procedure?: readonly FulfillmentProcedureStep[] | undefined;
}

/** Une étape de procédure de livraison, telle qu'une commande la fige. */
export interface FulfillmentProcedureStep {
  readonly title: string;
  readonly body: string;
}

/**
 * Le même bloc, en schéma — le JSON figé est **validé** à la relecture, jamais
 * casté : une commande d'avant la colonne n'en porte pas, et une forme
 * inattendue ne doit pas remonter en vue.
 */
const decisionOf = <T extends z.ZodTypeAny>(value: T) =>
  z.object({ value, source: fulfillmentSourceSchema });

export const orderFulfillmentSchema = z.object({
  window: decisionOf(fulfillmentWindowSchema.nullable()),
  contact: decisionOf(deliveryContactSchema.nullable()),
  signatureRequired: decisionOf(z.boolean()),
  addressNote: z.string().optional(),
  procedure: z.array(z.object({ title: z.string(), body: z.string() })).optional(),
});

/** Une commande, telle que la liste/le détail l'affichent. */
/**
 * La TVA d'un taux, telle que la commande l'a **figée**.
 *
 * Jumelle volontaire de `VatShare` (`@lfd/money`) : ce paquet-là la CALCULE, ce
 * contrat-ci la TRANSPORTE — et un contrat ne dépend pas d'un moteur de calcul.
 * Les deux formes doivent rester identiques ; si l'une bouge, l'autre aussi.
 */
export const vatShareSchema = z.object({
  /** En pourcentage : `5.5`, jamais `0.055`. */
  rate: z.number(),
  amountCents: z.number().int(),
});
export const vatSharesSchema = z.array(vatShareSchema);

/**
 * **Les TTC des termes d'une commande composée en TTC** — celle d'un
 * particulier (`exact_ht`, plan `documentation/pricing/centime-et-tva/le-ttc-fait-foi.md`,
 * § 7) : la remise retrait, le bon imputé et le port, tels que le client les
 * a payés. Absents d'une commande pro ou antérieure : ses documents lisent
 * alors les HT.
 */
export const orderTtcTermsSchema = z.object({
  discountCents: z.number().int(),
  voucherCents: z.number().int(),
  deliveryFeeCents: z.number().int(),
});
export interface OrderTtcTerms {
  readonly discountCents: number;
  readonly voucherCents: number;
  readonly deliveryFeeCents: number;
}

/**
 * **La part d'un taux d'une commande composée en TTC**, figée à la passation
 * (`orders.ttc_by_rate`, plan du centime) : le net du taux — lignes, moins
 * remise et bon, plus port —, sa TVA extraite et son HT. Σ `ttcCents` = total.
 */
export const orderRateAmountsSchema = z.object({
  rate: z.number(),
  htCents: z.number().int(),
  vatCents: z.number().int(),
  ttcCents: z.number().int(),
});
export const orderRatesAmountsSchema = z.array(orderRateAmountsSchema);
export interface OrderRateAmounts {
  readonly rate: number;
  readonly htCents: number;
  readonly vatCents: number;
  readonly ttcCents: number;
}
export type VatShareView = z.infer<typeof vatShareSchema>;

/**
 * **L'assiette de la remise de retrait**, quand elle ne couvre pas tout le
 * panier (`documentation/promotions/promotions.md`, § 2.17,
 * lot C) : de quoi écrire « remise retrait sur X € éligibles ».
 *
 * Servie **seulement** quand une remise de retrait s'applique ET qu'au moins
 * une ligne en est exclue ; absente sinon — un panier entièrement couvert n'a
 * rien de neuf à dire. Montants en centimes, déjà arrondis par ligne : ce sont
 * des sommes de totaux de ligne, jamais une ventilation.
 */
export interface PickupDiscountBaseView {
  /** La somme HT des lignes couvertes — l'assiette sur laquelle la remise a été calculée. */
  readonly eligibleHtCents: number;
  /**
   * La somme TTC des mêmes lignes, celle qu'un particulier lit. `null` quand
   * une ligne couverte n'a pas de TTC scellé (commande pro, ou antérieure à R3).
   */
  readonly eligibleTtcCents: number | null;
  /** Les SKU que la remise ne couvre pas, dans l'ordre des lignes. */
  readonly excludedSkus: readonly string[];
}

export interface OrderView {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  /** État du règlement (découplé de `status`, l'avancement de production). */
  readonly paymentStatus: PaymentStatus;
  /**
   * **Le régime de règlement**, calculé une fois au serveur
   * (`settlementRegimeOf`) — `account` = un pro au compte, dont le bon
   * n'affiche que le HT : la TVA et le TTC sont sur la facture du mois (plan
   * `bons-et-facture-concordants`, F5). Les écrans lisent CE champ, jamais une
   * recopie du critère `not_required ∧ total > 0`.
   */
  readonly settlement: SettlementRegime;
  readonly requestedDeliveryDate: string | null;
  /** Mode d'acheminement de cette commande. */
  readonly fulfillmentMethod: FulfillmentMethod;
  /** Adresse de livraison d'entreprise (héritage), ou `null`. */
  readonly deliveryAddressId: string | null;
  /** Adresse de livraison **libre figée** (coursier), ou `null` en retrait. */
  readonly deliveryAddress: BillingAddressPayload | null;
  /** Adresse de retrait **figée** au moment de la commande, ou `null` en livraison. */
  readonly pickupAddress: BillingAddressPayload | null;
  /**
   * L'identifiant du point de retrait de la commande (le `siteId` figé avec
   * son adresse, lot S2), ou `null` : livraison, ou commande d'avant le lot.
   * Ce que la modification renvoie en `pickupAddressId` (voir
   * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »).
   */
  readonly pickupAddressId: string | null;
  /**
   * Ce qui a été **convenu** pour l'acheminement, figé à la commande, chaque
   * valeur avec sa provenance : la tranche horaire demandée, qui reçoit, et si
   * une signature est exigée.
   *
   * Figé et non relu : ces trois valeurs viennent de réglages qui peuvent
   * changer demain. Un bon de livraison déjà imprimé ne doit pas se mettre à
   * dire autre chose que le papier qui est parti en tournée.
   */
  readonly fulfillment: OrderFulfillment;
  readonly note: string;
  /**
   * L'engagement budgétaire d'un organisme public, saisi à la passation ou
   * corrigé depuis ; absent pour toute commande qui n'en porte pas.
   */
  readonly budgetCommitment?: BudgetCommitmentView;
  /**
   * La référence de commande donnée par le client, saisie à la passation,
   * héritée de la commande d'origine ou corrigée depuis ; absente quand la
   * commande n'en porte pas.
   */
  readonly externalOrderNumber?: string;
  /**
   * La commande dont la facture à part porte celle-ci : elle-même, ou celle
   * dont elle est le complément ou le reliquat. Absente : la facture habituelle
   * du client. Ne dit ni montant ni numéro de facture.
   */
  readonly separateInvoice?: { readonly orderNumber: string };
  /** Sous-total marchandises **HT**, en centimes. */
  readonly subtotalCents: number;
  /** Remise (retrait) déduite du sous-total, en centimes. `0` si aucune. */
  readonly discountCents: number;
  /**
   * La part du **bon de fidélité** imputée, HT, en centimes — distincte de la
   * remise du point de retrait, parce que la facture et l'assiette des points
   * les distinguent. `0` sans bon, et pour toute commande antérieure.
   */
  readonly voucherDiscountCents: number;
  /**
   * Les TTC de la remise, du bon et du port d'une commande de particulier
   * composée en TTC ({@link OrderTtcTerms}) — absent sinon.
   */
  readonly ttcTerms?: OrderTtcTerms;
  /**
   * La part figée de chaque taux d'une commande composée en TTC
   * ({@link OrderRateAmounts}), taux croissants — absente sinon.
   */
  readonly ttcByRate?: readonly OrderRateAmounts[];
  /**
   * **Ce qui a produit** `discountCents`, figé à la commande : le taux ou le
   * montant de la remise du point de retrait. Sans lui, une facture ne peut dire
   * que « Remise 70,68 € » — jamais « Retrait au labo −20 % ». Le déduire d'une
   * division mentirait dès qu'il s'agit d'une remise en euros, ou dès qu'un
   * arrondi décale le rapport. `null` = aucune remise (ou commande antérieure au
   * snapshot).
   */
  readonly discountAdjustment: CartAdjustment | null;
  /**
   * Le libellé de la promotion panier, dans l'audience de l'acheteur, FIGÉ à
   * la passation (L8b, plan des promotions § 15.8). Absent sur une commande
   * d'avant, ou sans promotion : le papier dit alors « Remise retrait <point> ».
   */
  readonly discountLabel?: DiscountLabelView;
  /**
   * **Une entrée par remise de panier, dans l'ordre d'application** (plan des
   * promotions, § 18.6, lot M6) — présente seulement quand la commande en
   * porte PLUSIEURS ; leur somme est `discountCents`. Absente : une remise au
   * plus, que `discountCents`, `discountAdjustment` et `discountLabel` disent
   * comme hier. `discountLabel` reste servi, et se lit déprécié à côté.
   */
  readonly discounts?: readonly OrderDiscountView[];
  /**
   * L'assiette de la remise de retrait, calculée sur les lignes **figées** —
   * présente seulement quand une remise s'applique et qu'une ligne en est
   * exclue. Cf. {@link PickupDiscountBaseView}.
   */
  readonly pickupDiscountBase?: PickupDiscountBaseView;
  /** Frais de livraison (zone) ajouté, HT, en centimes. `0` si aucun. */
  readonly deliveryFeeCents: number;
  /**
   * **Ce qui a produit** `deliveryFeeCents`, figé à la commande : le taux ou le
   * montant de la zone livrée.
   *
   * 🔴 **Il manquait, et c'était le dernier terme du panier à ne pas figer son
   * origine** (défaut R5, corrigé le 2026-09-09). La remise et la surtaxe
   * figeaient déjà le leur ; les frais de zone étaient un nombre nu — et
   * `zone.fee` est **mutable**. Une facture émise dans six mois n'aurait pas pu
   * nommer les frais qu'elle chiffre : « Livraison 24,00 € » sans jamais
   * pouvoir dire « Val d'Isère, 20 € forfaitaires » ni prouver que ce forfait
   * était celui du jour.
   *
   * `null` = retrait (aucun frais), ou **commande antérieure au 2026-09-09**.
   * Les deux se distinguent par `deliveryFeeCents` : nul dans le premier cas.
   */
  readonly deliveryFeeAdjustment: CartAdjustment | null;
  /**
   * **La livraison offerte**, figée à la passation — par le franco de la
   * route ou par une promotion « Livraison offerte ». Affichée, pas
   * comptable : `deliveryFeeCents` vaut alors 0 et aucun total n'en dépend.
   * Absente : livraison payée, retrait, ou rien d'offert.
   */
  readonly freeDelivery?: OrderFreeDeliveryView;
  /**
   * Surtaxe de commande tardive, HT, en centimes. `0` si aucune — c'est-à-dire
   * dans l'immense majorité des cas : elle n'existe que si un commercial a
   * accordé une dérogation à la limite de commande.
   */
  readonly lateFeeCents: number;
  /**
   * **Ce qui a produit** `lateFeeCents`, figé à la commande : l'ajustement et
   * le taux de TVA retenus ce jour-là.
   *
   * Même raison que {@link OrderView.discountAdjustment}, plus une : le taux
   * d'une surtaxe est un **réglage**, et il n'a pas de défaut. Le relire demain
   * donnerait celui d'aujourd'hui. `null` = aucune surtaxe.
   */
  readonly lateFeeAdjustment: LateFeeAdjustment | null;
  /**
   * **Le mode de TVA du port**, figé à la passation (plan
   * `architecture-tva-des-frais-de-port.md`, V3) : `standard` = taux normal,
   * `follows_goods` = au prorata des marchandises. `null` = commande passée
   * avant le réglage, donc au taux normal — l'écran le dit comme `standard`.
   */
  readonly deliveryVatMode: DeliveryVatMode | null;
  /** TVA totale (marchandises par taux + livraison + surtaxe), en centimes. */
  readonly vatCents: number;
  /**
   * La TVA **par taux**, figée à la passation — « dont TVA 5,5 % ».
   *
   * 🔴 Elle était calculée puis JETÉE : `computeOrderTotals` ne rendait que le
   * total. Un document qui veut le détail devait le refaire à la lecture — et le
   * bon de commande est **archivé**, donc un détail refabriqué après un
   * changement de règle d'arrondi ne dirait plus ce qui a été facturé.
   *
   * `null` = commande antérieure au 2026-09-07. Non rétro-remplie
   * volontairement : le document n'affiche alors qu'une ligne « dont TVA », ce
   * qui est vrai et vérifiable.
   */
  readonly vatShares: readonly VatShareView[] | null;
  /**
   * Total **TTC** = `max(0, subtotal − discount) + deliveryFee + lateFee + vat`.
   *
   * L'ordre des termes n'est pas cosmétique : la surtaxe s'ajoute **après** la
   * remise. On ne fait pas de geste commercial sur une pénalité de retard.
   */
  /**
   * **Le « Total HT » du bon**, calculé au serveur par `orderPretaxCents`
   * (`@lfd/money`) sur les colonnes figées — un écran le lit, il ne le
   * recalcule pas (plan L6, `le-prix-d-un-panier.md`).
   */
  readonly pretaxCents: number;
  readonly totalCents: number;
  readonly currency: string;
  /**
   * Qui a commandé, en clair : la raison sociale, ou la personne quand la
   * commande est **zéro friction**. Résolu au serveur — c'est une jointure.
   *
   * ⚠️ Ajouté le 2026-09-07 pour le bon de commande, qui nomme désormais son
   * destinataire. Ce n'est pas une fuite : la vue est servie au client, et ce
   * nom est le sien.
   */
  readonly customerLabel: string;
  /** L'entreprise cliente, ou `null` sur une commande personnelle. */
  readonly companyId: string | null;
  /** Panier récurrent d'origine (« récurrent »), ou `null` (commande ponctuelle). */
  readonly fromSubscriptionId: string | null;
  /**
   * Par quelle porte cette commande est entrée. Dérivé serveur — cf.
   * {@link OrderOrigin}. Le client le voit aussi, et c'est voulu : « saisie par
   * l'équipe » explique une commande qu'il ne se souvient pas d'avoir passée.
   */
  readonly origin: OrderOrigin;
  /**
   * Le membre de l'équipe qui l'a saisie, ou `null`. Un identifiant d'annuaire
   * et non un instantané du nom : un annuaire corrigé doit corriger l'affichage,
   * pas laisser un ancien nom figé sur la commande.
   */
  readonly placedByStaffId: string | null;
  /** Écarts vs le gabarit récurrent (pills +/−), ou `null` si non issue d'un abonnement. */
  readonly recurringDeltas: RecurringDeltas | null;
  /** ISO. Passée le. */
  readonly placedAt: string;
  readonly lines: readonly OrderLineView[];
  /** Le cadeau de la commande, à part de `lines` ; absent sans cadeau. Cf. {@link QuotedGiftView}. */
  readonly gifts?: readonly OrderGiftView[];
  /**
   * Le **jeton de retrait** — ce que le QR du client encode, et rien d'autre.
   * Émis à la passation pour les seules commandes en **retrait** ; `null` en
   * coursier (il n'y a pas de comptoir) et sur les commandes antérieures.
   *
   * Il descend jusqu'au client parce que c'est lui qui doit le présenter. Ça n'en
   * fait pas une faille : le jeton n'ouvre qu'une porte **staff**, qui exige une
   * session admin. Le connaître ne permet pas d'attester son propre retrait.
   */
  readonly handoverToken: string | null;
  /**
   * ISO de l'entrée **au fournil**, ou `null` — le plan du soir n'est pas encore
   * arrêté pour cette journée.
   *
   * C'est l'instant de la clôture qui l'a inscrite, propagé au commerce par
   * `ProductionDayClosedEvent`. Il date une étape du suivi client que rien ne
   * datait : jusqu'au 2026-09-07, l'écran affichait « au fournil » sans heure
   * faute de source, et le disait.
   */
  readonly confirmedAt: string | null;
  /**
   * ISO du **colisage** — le bac fermé, constaté au fournil —, ou `null`.
   *
   * Propagé par `OrderPackedEvent`. Ce n'est pas l'heure où le client peut
   * venir : c'est celle où son sac a été fait.
   */
  readonly readyAt: string | null;
  /** ISO du retrait en main propre, ou `null` — la commande attend encore. */
  readonly handedOverAt: string | null;
  /**
   * Les **remboursements Stripe constatés**, dans l'ordre de leur constat
   * (lot R1 du plan `facture-carte-et-remboursements.md`) — vide pour
   * l'immense majorité des commandes. Seuls les `succeeded` comptent dans le
   * cumul ; les autres disent ce qui est en cours, ou ce qui a échoué.
   */
  readonly refunds: readonly OrderRefundView[];
  /**
   * Le cumul des remboursements RÉUSSIS, en centimes (`0` sans remboursement)
   * — lu sur la position du bloc `card-payment` (plan M2, §3.3 : une seule
   * arithmétique), jamais recalculé depuis `refunds`. Il est dans la vue
   * staff aussi parce que la vue client en est un sous-ensemble STRUCTUREL :
   * les composants partagés reçoivent l'une ou l'autre.
   */
  readonly refundedCents: number;
}

/** Le statut d'un remboursement chez Stripe (`Refund.status`), recopié tel quel. */
export const orderRefundStatusSchema = z.enum([
  "pending",
  "requires_action",
  "succeeded",
  "failed",
  "canceled",
]);
export type OrderRefundStatus = z.infer<typeof orderRefundStatusSchema>;

/** Un remboursement constaté sur une commande. Aucun identifiant du prestataire. */
export interface OrderRefundView {
  /** Centimes, > 0. */
  readonly amountCents: number;
  readonly status: OrderRefundStatus;
  /**
   * ISO — l'instant du prestataire pour un `provider`, celui du geste de
   * l'équipe pour un `manual` ; jamais celui de notre constat.
   */
  readonly refundedAt: string;
  /**
   * `provider` : constaté chez le prestataire ; `manual` : « rendu
   * autrement » par l'équipe, hors de la plateforme (plan M2, §5.5).
   */
  readonly source: "provider" | "manual";
}

// ─── La commande telle qu'un CLIENT la reçoit ────────────────────────────────

/**
 * **Un étage tarifaire, tel qu'un client le lit** : son libellé, et rien d'autre.
 *
 * Ce que la vue staff porte en plus n'explique pas un prix à celui qui l'a payé,
 * il décrit la machine qui l'a produit : `ruleId` (une clé de nos règles),
 * `stage` (le nom de nos étages), `scope`, `resultMillicents` (le prix
 * intermédiaire de chaque passe) et surtout `supersedes` — le **libellé
 * commercial des règles rivales**, c'est-à-dire le nom des promotions que ce
 * client n'a pas eues.
 *
 * Le libellé, lui, est écrit POUR le client : c'est ce que le contrat en dit
 * ({@link PriceStepView}), et c'est ce que l'écran de commande affiche des deux
 * côtés depuis toujours.
 */
export interface CustomerPriceStepView {
  readonly label: string;
}

/**
 * **La trace du prix telle qu'un client la reçoit** — pourquoi ce prix, sans la
 * marge qui l'a borné.
 *
 * 🔴 `GET /orders/mine`, `GET /orders/:id` et `GET /companies/:id/orders`
 * servaient {@link OrderLinePricingTrace} **en entier**, alors que
 * `POST /orders/quote` avait été rétrécie exactement pour ça. Ce qui partait au
 * client : l'identifiant et le libellé de chaque règle, et
 * `floorDecision` — le **plancher**, c'est-à-dire la marge, avec les preuves qui
 * l'ont ouvert (défaut R27, corrigé le 2026-09-09).
 *
 * **La règle de tri est celle du devis** : un champ passe s'il répond à
 * « combien ça m'a coûté, et pourquoi ». Le reste appartient au comptoir.
 *
 * ⚠️ **`floored` reste, alors que le devis l'a perdu**, et l'asymétrie est
 * voulue. Sur un devis, le client choisit la quantité : faire varier la ligne
 * jusqu'à ce que le drapeau bascule **encadre le plancher** en quelques appels.
 * Sur une commande passée, il n'y a rien à faire varier — c'est un fait clos, et
 * l'écran l'affiche déjà des deux côtés (la pastille « plancher »). Le retirer
 * serait une décision commerciale, pas une fermeture de fuite.
 *
 * ⚠️ **`commitment` ne passe PAS**, bien qu'il ne porte que les chiffres du
 * client lui-même. Aucun écran ne le lit, et l'engagement de volume n'a pas
 * d'écran du tout (R6) : le champ se rouvrira quand quelqu'un l'affichera.
 * Élargir un contrat coûte un déploiement, le rétrécir en coûte trois.
 */
export interface CustomerOrderLinePricingTrace {
  /** Le tarif d'entrée, avant tout étage — celui du catalogue, que le client voit au rayon. */
  readonly basePriceMillicents: number;
  /**
   * Les PROMOTIONS qui ont produit un effet, dans l'ordre. Vide = aucune.
   * Une mercuriale, un palier ou un engagement n'y figure pas (Hugo,
   * 2026-11-02) : une baisse qui ne vient pas d'une promotion n'a pas de nom.
   */
  readonly steps: readonly CustomerPriceStepView[];
  /** Une limite a-t-elle **relevé** ce prix ? Cf. l'asymétrie ci-dessus. */
  readonly floored: boolean;
}

/** Une ligne de commande telle qu'un client la reçoit — cf. {@link CustomerOrderLinePricingTrace}. */
export interface CustomerOrderLineView {
  readonly sku: string;
  readonly productName: string;
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  readonly quantity: number;
  /** Cf. {@link OrderLineView.saleUnit}. */
  readonly saleUnit: OrderSaleUnit;
  readonly lineTotalCents: number;
  /** `null` sur une commande passée avant que la trace n'existe — cf. {@link OrderLineView.pricing}. */
  readonly pricing: CustomerOrderLinePricingTrace | null;
  /** Ce qui était déclaré au moment de commander — cf. {@link OrderLineView.allergens}. */
  readonly allergens: OrderLineAllergens | null;
  /** Cf. {@link OrderLineView.pickupDiscountEligible}. */
  readonly pickupDiscountEligible?: false;
  /** Cf. {@link OrderLineView.optionChoices}. */
  readonly optionChoices?: readonly OrderLineOptionChoiceView[];
  /**
   * L'étiquette et le TTC scellés d'une ligne de commande composée en TTC
   * (`exact_ht`) — absents sinon : « Mes commandes » les écrit au format du
   * ticket, un pro garde son affichage. `null` vaut l'absence : la vue
   * d'administration, qui porte ces champs en `number | null`, se rend dans le
   * même composant (2026-10-27).
   */
  readonly unitPriceTtcCents?: number | null;
  readonly lineTotalTtcCents?: number | null;
  /** Cf. {@link OrderLineView.gift}. */
  readonly gift?: true;
}

/**
 * **La commande telle qu'un client la reçoit.**
 *
 * Le premier niveau est celui de {@link OrderView}, champ pour champ : chacun y
 * a été décidé pour le client, et les trois qui pourraient surprendre portent
 * déjà leur raison ({@link OrderView.origin}, {@link OrderView.placedByStaffId},
 * {@link OrderView.handoverToken}). Ce que R27 a trouvé n'était pas là : c'était
 * dans `lines[].pricing`.
 *
 * ⚠️ **Écrite en entier plutôt que dérivée par un `Omit`**, et c'est le seul
 * point à ne pas « simplifier ». Un `Omit` ferait entrer ici tout champ ajouté
 * demain à la vue staff, et {@link toCustomerOrder} ne compilerait plus tant
 * qu'on ne l'aurait pas recopié — le geste le plus court serait alors de le
 * laisser passer. Écrite à la main, elle ignore ce champ : il n'atteint pas le
 * client, et personne n'a eu à y penser.
 */
export interface CustomerOrderView {
  readonly id: string;
  readonly orderNumber: string;
  readonly status: OrderStatus;
  readonly paymentStatus: PaymentStatus;
  /** Cf. {@link OrderView.settlement}. */
  readonly settlement: SettlementRegime;
  readonly requestedDeliveryDate: string | null;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly deliveryAddressId: string | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  readonly pickupAddress: BillingAddressPayload | null;
  /** Cf. {@link OrderView.pickupAddressId}. */
  readonly pickupAddressId: string | null;
  readonly fulfillment: OrderFulfillment;
  readonly note: string;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly discountAdjustment: CartAdjustment | null;
  /** Cf. {@link OrderView.discounts} — absente avec une remise au plus. */
  readonly discounts?: readonly OrderDiscountView[];
  /**
   * Cf. {@link OrderView.discountLabel} — servi pour que « Mes commandes »
   * nomme une remise SEULE par sa promotion (décision du 2026-11-01).
   * Absent sans libellé figé : l'écran garde la phrase du point.
   */
  readonly discountLabel?: DiscountLabelView;
  /** Cf. {@link OrderView.pickupDiscountBase}. */
  readonly pickupDiscountBase?: PickupDiscountBaseView;
  readonly voucherDiscountCents: number;
  readonly deliveryFeeCents: number;
  readonly deliveryFeeAdjustment: CartAdjustment | null;
  /**
   * Cf. {@link OrderView.freeDelivery} — le client relit ce qui lui a été
   * offert, comme sur son bon. Absente : rien d'offert.
   */
  readonly freeDelivery?: OrderFreeDeliveryView;
  readonly lateFeeCents: number;
  readonly lateFeeAdjustment: LateFeeAdjustment | null;
  readonly deliveryVatMode: DeliveryVatMode | null;
  readonly vatCents: number;
  readonly vatShares: readonly VatShareView[] | null;
  /** Cf. {@link OrderView.pretaxCents}. */
  readonly pretaxCents: number;
  readonly totalCents: number;
  readonly currency: string;
  readonly customerLabel: string;
  readonly companyId: string | null;
  readonly fromSubscriptionId: string | null;
  readonly origin: OrderOrigin;
  readonly placedByStaffId: string | null;
  readonly recurringDeltas: RecurringDeltas | null;
  readonly placedAt: string;
  readonly lines: readonly CustomerOrderLineView[];
  /** Cf. {@link OrderView.gifts}. */
  readonly gifts?: readonly OrderGiftView[];
  readonly handoverToken: string | null;
  readonly confirmedAt: string | null;
  readonly readyAt: string | null;
  readonly handedOverAt: string | null;
  /**
   * Le cumul des remboursements réussis, en centimes (`0` sans remboursement).
   * Le client lit « remboursée en partie (x €) » quand il est positif et que
   * `paymentStatus` n'est pas `refunded` — pas le détail : un remboursement en
   * attente ou en échec ne lui dit rien d'utile.
   */
  readonly refundedCents: number;
  /** Cf. {@link OrderView.ttcTerms} — présent sur une commande composée en TTC seulement. */
  readonly ttcTerms?: OrderTtcTerms;
  /** Cf. {@link OrderView.ttcByRate}. */
  readonly ttcByRate?: readonly OrderRateAmounts[];
  /**
   * Le numéro d'engagement et le code service du bon de commande d'un
   * organisme public : le client les a saisis, il les relit. Absent sinon.
   */
  readonly budgetCommitment?: BudgetCommitmentView;
  /** Sa référence de commande, qu'il relit et corrige ; absente quand la commande n'en porte pas. */
  readonly externalOrderNumber?: string;
  /**
   * La commande dont la facture à part porte celle-ci : elle-même, ou celle
   * dont elle est le complément ou le reliquat. Absente : la facture habituelle
   * du client. Ne dit ni montant ni numéro de facture.
   */
  readonly separateInvoice?: { readonly orderNumber: string };
}

/**
 * La commande staff → la commande client, **champ par champ**.
 *
 * Jamais un `omit` ni un `...view` : retirer des clés laisse la vue s'élargir en
 * silence, alors qu'une liste oblige à décider pour chaque champ ajouté. C'est
 * la seule barrière qui survive à un contributeur qui ne connaît pas ce
 * commentaire — TypeScript, lui, accepte le surplus dès que l'objet n'est pas un
 * littéral.
 *
 * Même geste que {@link toCustomerQuote}, sur l'autre moitié du cycle : le devis
 * était rétréci depuis le 2026-09-09, la commande **passée** ne l'était pas.
 *
 * Une commande facturée hors de l'application perd en plus ses montants
 * ({@link withoutAmounts}) : décidé ici, au serveur, pour la liste comme pour
 * le détail.
 */
export function toCustomerOrder(view: OrderView): CustomerOrderView {
  const order = narrowedOrder(view);
  return customerReadsAmounts(view.settlement) ? order : withoutAmounts(order);
}

function narrowedOrder(view: OrderView): CustomerOrderView {
  return {
    id: view.id,
    orderNumber: view.orderNumber,
    status: view.status,
    paymentStatus: view.paymentStatus,
    settlement: view.settlement,
    requestedDeliveryDate: view.requestedDeliveryDate,
    fulfillmentMethod: view.fulfillmentMethod,
    deliveryAddressId: view.deliveryAddressId,
    deliveryAddress: view.deliveryAddress,
    pickupAddress: view.pickupAddress,
    pickupAddressId: view.pickupAddressId,
    fulfillment: view.fulfillment,
    note: view.note,
    subtotalCents: view.subtotalCents,
    discountCents: view.discountCents,
    discountAdjustment: view.discountAdjustment,
    ...(view.discounts === undefined ? {} : { discounts: view.discounts }),
    ...(view.discountLabel === undefined ? {} : { discountLabel: view.discountLabel }),
    ...(view.pickupDiscountBase === undefined
      ? {}
      : { pickupDiscountBase: view.pickupDiscountBase }),
    voucherDiscountCents: view.voucherDiscountCents,
    deliveryFeeCents: view.deliveryFeeCents,
    deliveryFeeAdjustment: view.deliveryFeeAdjustment,
    ...(view.freeDelivery === undefined ? {} : { freeDelivery: view.freeDelivery }),
    lateFeeCents: view.lateFeeCents,
    lateFeeAdjustment: view.lateFeeAdjustment,
    deliveryVatMode: view.deliveryVatMode,
    vatCents: view.vatCents,
    vatShares: view.vatShares,
    pretaxCents: view.pretaxCents,
    totalCents: view.totalCents,
    currency: view.currency,
    customerLabel: view.customerLabel,
    companyId: view.companyId,
    fromSubscriptionId: view.fromSubscriptionId,
    origin: view.origin,
    placedByStaffId: view.placedByStaffId,
    recurringDeltas: view.recurringDeltas,
    placedAt: view.placedAt,
    lines: view.lines.map((line) => ({
      sku: line.sku,
      productName: line.productName,
      unitPriceMillicents: line.unitPriceMillicents,
      vatRate: line.vatRate,
      quantity: line.quantity,
      saleUnit: line.saleUnit,
      lineTotalCents: line.lineTotalCents,
      pricing:
        line.pricing === null
          ? null
          : {
              basePriceMillicents: line.pricing.basePriceMillicents,
              // Seules les promotions se nomment (Hugo, 2026-11-02) : une baisse
              // de mercuriale, de palier ou d'engagement n'a pas de mention.
              steps: line.pricing.steps
                .filter((step) => step.stage === "promotion")
                .map((step) => ({ label: step.label })),
              floored: line.pricing.floored,
            },
      allergens: line.allergens,
      ...(line.pickupDiscountEligible === false ? { pickupDiscountEligible: false as const } : {}),
      ...(line.gift === true ? { gift: true as const } : {}),
      // Les options sont celles du client lui-même : elles sortent telles quelles.
      ...(line.optionChoices === undefined ? {} : { optionChoices: line.optionChoices }),
      // Les TTC scellés ne sortent que pour une commande composée en TTC.
      ...(view.ttcTerms === undefined ||
      line.unitPriceTtcCents === null ||
      line.lineTotalTtcCents === null
        ? {}
        : { unitPriceTtcCents: line.unitPriceTtcCents, lineTotalTtcCents: line.lineTotalTtcCents }),
    })),
    ...(view.gifts === undefined ? {} : { gifts: view.gifts }),
    // Pas de QR tant que la commande n'est pas réglée — cf. `exposedHandoverToken`.
    handoverToken: exposedHandoverToken(view),
    confirmedAt: view.confirmedAt,
    readyAt: view.readyAt,
    handedOverAt: view.handedOverAt,
    refundedCents: view.refundedCents,
    ...(view.ttcTerms === undefined ? {} : { ttcTerms: view.ttcTerms }),
    ...(view.ttcByRate === undefined ? {} : { ttcByRate: view.ttcByRate }),
    ...(view.budgetCommitment === undefined ? {} : { budgetCommitment: view.budgetCommitment }),
    ...(view.externalOrderNumber === undefined
      ? {}
      : { externalOrderNumber: view.externalOrderNumber }),
    ...(view.separateInvoice === undefined ? {} : { separateInvoice: view.separateInvoice }),
  };
}

/**
 * Détails de paiement renvoyés **quand une carte est requise** : au checkout
 * (société `per_order`), au règlement d'une commande en attente. La page fait
 * payer par l'instruction `collection`, pour le montant `amountCents` (le
 * total ré-résolu serveur). Absent de la passation = aucun paiement carte
 * requis (terme différé) : la commande est déjà passée.
 */
export interface OrderPaymentIntent {
  /** Comment faire payer le client, quel que soit le prestataire. */
  readonly collection: CardCollection;
  /** Le total à encaisser, en **centimes** : un montant, pas un prix unitaire. */
  readonly amountCents: number;
}

/**
 * Réponse de passation : l'identifiant et le numéro humain de la commande, plus —
 * seulement pour les sociétés `per_order` — l'intention de paiement à régler par
 * carte. `payment` absent = commande facturée sur terme, rien à encaisser au
 * checkout.
 */
export interface PlacedOrderResponse {
  readonly id: string;
  readonly orderNumber: string;
  readonly payment?: OrderPaymentIntent;
  /**
   * Le régime de la commande passée (F5) — c'est lui qui dit à la confirmation
   * qu'un pro au compte ne lit que du HT. Absent sur la route publique, qui ne
   * place jamais au compte (`PlaceShopOrderHandler.settle`, vérifié le
   * 2026-10-09) : son absence se lit « pas au compte ».
   */
  readonly settlement?: SettlementRegime;
  /** La commande aura sa propre facture — lu sur la commande écrite, rejeu compris ; absent sinon. */
  readonly separateInvoice?: true;
  /**
   * Les points que cette commande AURAIT rapportés avec un compte — servi
   * seulement par la route sans compte (`POST /shop/orders`), absent de
   * `POST /orders`. Un conditionnel : l'invité ne gagne rien, et la commande
   * n'est pas rattachée au compte qu'il créerait ensuite. `null` quand elle
   * n'en aurait rapporté aucun, ou sur un rejeu.
   */
  readonly loyaltyPointsWithAccount?: number | null;
  /**
   * Le bonus de bienvenue que la personne recevrait en créant son compte
   * MAINTENANT avec cette adresse (code e-mail ou Google). `null` quand le
   * bonus est éteint ou le programme fermé au public, et sur un rejeu. Absent
   * des réponses antérieures au lot D du plan bienvenue.
   */
  readonly welcomeBonusPoints?: number | null;
}

// ─── Surface ADMIN (staff) ───────────────────────────────────────────────────

// La liste staff (`AdminOrderRow`, ses filtres, sa page) vit dans
// `admin-order-list.ts` depuis le 2026-10-12 (page-commandes, lot C1).

/**
 * **D'où vient la marchandise d'une saisie de l'équipe** (plan
 * `limites-de-commande/jour-meme-sur-stock.md`, lot L4) :
 * `planned` — fabriquée pour elle, le comportement d'avant ; `shelf` — prise
 * dans la vitrine du point, aujourd'hui (le raccourci « Retrait immédiat »).
 *
 * Seule l'équipe l'envoie : pour un client, c'est le serveur qui décide
 * (aujourd'hui sur un plan arrêté). Absente = `planned`, ce qu'envoyait
 * l'écran avant le lot — un défaut qui ne change rien à ce qui existe.
 */
export const staffOrderSupplySchema = z.enum(["planned", "shelf"]);
export type StaffOrderSupply = z.infer<typeof staffOrderSupplySchema>;

/**
 * **D'où vient la marchandise d'une commande**, telle que les vues de
 * l'équipe la montrent (plan `limites-de-commande/jour-meme-sur-stock.md`,
 * §5, lot L6 : le badge « sur stock » des Commandes et de la Supervision) :
 * `planned` — fabriquée pour elle ; `shelf` — prise dans la vitrine de son
 * point, aujourd'hui ; `after_the_fact` — un complément constaté après coup,
 * né remis le jour de sa commande d'origine
 * (`comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 * Figée à la passation, décidée par le serveur — jamais par un écran :
 * {@link staffOrderSupplySchema} n'a pas `after_the_fact`.
 */
export const orderSupplySchema = z.enum(["planned", "shelf", "after_the_fact"]);
export type OrderSupply = z.infer<typeof orderSupplySchema>;

/**
 * **Le raccourci de saisie** que l'écran de l'équipe déclare (plan
 * `limites-de-commande/jour-meme-sur-stock.md`, lot L6) :
 * `immediate_pickup` est le « Retrait immédiat » du comptoir. Une trace, que
 * le serveur garde sur la commande pour compter combien de fois il a servi et
 * pour quelle clientèle ; il ne décide de rien.
 *
 * Le serveur ne l'accepte que sur une commande prise sur la vitrine
 * (`supply: "shelf"`), donc un retrait d'aujourd'hui à un point — refus
 * `orders.shelf.shortcut_off_shelf` sinon.
 */
export const staffEntryShortcutSchema = z.enum(["immediate_pickup"]);
export type StaffEntryShortcut = z.infer<typeof staffEntryShortcutSchema>;

/**
 * **D'où vient la saisie de l'équipe** (Hugo, 2026-11-03, E4 étendu — plan
 * `documentation/commandes/passation/commande-passee-par-l-equipe.md`, § 8.1). Le raccourci
 * ne couvre que le « Retrait immédiat » ; une commande PROGRAMMÉE ouverte au
 * comptoir n'envoyait rien qui la distingue de celle du commercial. `counter`
 * fait refuser le lien de règlement, quel que soit l'approvisionnement.
 * Absent : la saisie du commercial, comme avant. Enum pour s'étendre.
 */
export const staffEntryOriginSchema = z.enum(["counter"]);
export type StaffEntryOrigin = z.infer<typeof staffEntryOriginSchema>;

/**
 * **Ce que le serveur facturera**, demandé avant de valider.
 *
 * Le panier du staff affichait le tarif du CATALOGUE pendant que le serveur
 * facturait le prix RÉSOLU — mercuriale du client, palier de volume atteint,
 * promotion en cours. Un commercial annonçait donc au téléphone un prix que la
 * commande contredisait ensuite.
 *
 * Le prix ne peut pas se calculer dans le navigateur : il dépend du **client**
 * (sa mercuriale) et de la **quantité** (le palier), et le recalculer là-bas
 * donnerait une seconde implémentation de la règle d'arrondi — donc un écart
 * d'un centime, découvert devant le client.
 */
export const orderQuotePayloadSchema = z.object({
  /** `null` pour une commande sans entreprise : seules les règles ouvertes à tous jouent. */
  companyId: z.string().min(1).nullable(),
  /**
   * Les lignes du devis, **sans borne de quantité** : un engagement de saison
   * n'est pas un panier (cf. {@link quoteQuantitySchema}).
   */
  lines: z.array(quoteLineInputSchema).min(1).max(MAX_ORDER_LINES),
  /**
   * Le jour de retrait/livraison visé, s'il est déjà choisi — la même forme
   * que `requestedDeliveryDate` à la passation. Absent : le devis ne dit rien
   * de l'heure limite (`cutoff: null`). Ajouté le 2026-10-21 (point 8 de
   * `limites-de-commande/schema-des-reglages.md`).
   */
  requestedDeliveryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u, "date de retrait/livraison (AAAA-MM-JJ)")
    .optional(),
  /**
   * La marque que la saisie de l'équipe enverra (lot L4) : un devis `shelf`
   * ne dit pas d'heure limite, la passation n'en opposera pas. Lue pour
   * l'équipe seulement ; pour un client, le serveur décide.
   */
  supply: staffOrderSupplySchema.optional(),
});
export type OrderQuotePayload = z.infer<typeof orderQuotePayloadSchema>;

/** Une ligne estimée : ce qu'elle coûte, et pourquoi. */
export interface OrderQuoteLineView {
  readonly sku: string;
  readonly productName: string;
  /** Le tarif d'entrée, avant tout étage — celui du catalogue. */
  readonly canonicalMillicents: number;
  /** Le prix **réellement facturé** à cette quantité, pour ce client. */
  readonly unitPriceMillicents: number;
  readonly quantity: number;
  /** L'unité de la quantité : au poids, des grammes, et des prix au kilo. */
  readonly saleUnit: OrderSaleUnit;
  readonly vatRate: number;
  /** Les étages qui ont produit un effet. Vide = le tarif d'entrée s'applique tel quel. */
  readonly steps: readonly PriceStepView[];
  /** Une limite a-t-elle **relevé** ce prix ? */
  readonly floored: boolean;
  /**
   * La **mercuriale** qui scelle la chaîne pour ce client, ou `null`.
   *
   * Sans elle, un commercial voyant sa promotion absente du devis ne saurait pas
   * si elle a expiré ou si le tarif négocié du client l'écarte.
   */
  readonly sealedByRuleId: string | null;
  /** Les règles que ce scellement a écartées. */
  readonly sealedRuleIds: readonly string[];
  /**
   * Le barème qui vise l'article, **palier par palier**, ou `null`.
   *
   * Chaque ligne est une résolution complète à la quantité du palier, pas un
   * « canonique × (1 − remise) » : une promotion compose avec le palier, un
   * plancher peut le relever, et un devis qui l'ignorerait annoncerait un prix
   * que la commande contredirait.
   */
  readonly volumeTiers: readonly VolumeTierPriceView[] | null;
  /** La limite qui vise l'article, en **millicentimes**. `null` = aucune n'est posée. */
  readonly floorMillicents: number | null;
}

/**
 * **Le devis tel qu'un CLIENT le reçoit** — la même résolution, amputée de la
 * machinerie qui la produit.
 *
 * 🔴 `POST /orders/quote` est une surface **client**, et elle rendait
 * `OrderQuoteView` en entier : `steps` (l'identifiant ET le libellé commercial
 * de chaque règle, plus les rivales qu'elle a évincées), `sealedByRuleId`,
 * `sealedRuleIds`, `floorMillicents` — le plancher, c'est-à-dire la marge — et
 * `floored`, qui dit qu'une limite a relevé ce prix, donc qu'il en existe une.
 *
 * Aucun front client ne l'appelait encore ; la route, elle, était ouverte à qui
 * porte un jeton. Le mur du devis protège la mercuriale d'un CONCURRENT ; il ne
 * protégeait pas la machinerie qui fabrique nos prix contre le client lui-même.
 *
 * **La règle de tri** : un champ passe s'il répond à « combien ça me coûte, et à
 * partir de quelle quantité ça baisse ». Le reste appartient au comptoir.
 *
 * ⚠️ Une vue NEUVE et non des champs rendus optionnels : un champ absent
 * « parce que client » et un champ absent « parce qu'il n'y en a pas » se
 * liraient pareil, et la distinction reviendrait au front. La conversion est
 * explicite ({@link toCustomerQuote}) parce que TypeScript accepte le surplus
 * dès que l'objet n'est pas un littéral — un champ ajouté demain à la vue staff
 * fuirait sans qu'une ligne rougisse.
 */
export interface CustomerOrderQuoteLineView {
  readonly sku: string;
  readonly productName: string;
  /** Le tarif d'entrée, avant tout étage — celui du catalogue. */
  readonly canonicalMillicents: number;
  /** Le prix **réellement facturé** à cette quantité, pour ce client. */
  readonly unitPriceMillicents: number;
  readonly quantity: number;
  /** L'unité de la quantité : au poids, des grammes, et des prix au kilo. */
  readonly saleUnit: OrderSaleUnit;
  readonly vatRate: number;
  /**
   * Le barème qui vise l'article, palier par palier, ou `null`.
   *
   * Il reste : `minQuantity`, `unitPriceMillicents` et `discountBp` ne nomment
   * aucune règle et ne disent aucune marge — ce sont des prix que ce client
   * obtiendrait vraiment, donc la moitié exacte de la règle de tri.
   *
   * Ce qu'il divulgue tout de même, et qu'il faut assumer plutôt que découvrir :
   * **la forme de l'échelle**, c'est-à-dire où les seuils sont posés.
   */
  readonly volumeTiers: readonly VolumeTierPriceView[] | null;
}

/** Le devis d'un client : ses lignes, et le sous-total HT. */
export interface CustomerOrderQuoteView {
  readonly lines: readonly CustomerOrderQuoteLineView[];
  readonly subtotalCents: number;
}

/**
 * Le devis staff → le devis client, **champ par champ**.
 *
 * Écrite comme une liste explicite, jamais comme un `omit` : retirer des clés
 * laisse la vue s'élargir en silence, alors qu'une liste oblige à décider pour
 * chaque champ ajouté. C'est la seule barrière qui survive à un contributeur qui
 * ne connaît pas ce commentaire.
 */
export function toCustomerQuote(view: OrderQuoteView): CustomerOrderQuoteView {
  return {
    subtotalCents: view.subtotalCents,
    lines: view.lines.map((line) => ({
      sku: line.sku,
      productName: line.productName,
      canonicalMillicents: line.canonicalMillicents,
      unitPriceMillicents: line.unitPriceMillicents,
      quantity: line.quantity,
      saleUnit: line.saleUnit,
      vatRate: line.vatRate,
      volumeTiers: line.volumeTiers,
    })),
  };
}

/**
 * **Où en est l'heure limite** pour le jour visé par un devis — un SIGNAL,
 * jamais un refus : le devis répond toujours, et seule la passation refuse.
 *
 * Calculé par la même décision que la passation (la plus stricte entre la
 * règle générale et la limite de chaque article) : un devis accepté puis
 * refusé à la caisse était le point 8 de `schema-des-reglages.md`.
 */
export interface OrderQuoteCutoffView {
  /** `open` passe ; `grace` ne passe qu'avec une dérogation ; `closed` ne passe plus. */
  readonly status: OrderCutoffStatus;
  /**
   * ISO 8601. `open` : l'instant limite (grâce non comprise), ou `null` s'il
   * n'y a rien à opposer ; `grace` : la fin du rattrapage ; `closed` : `null`.
   */
  readonly until: string | null;
  /**
   * Les limites de produit que la saisie passerait, dans l'ordre du panier :
   * l'écran demande alors le motif. Vide sans le droit de passer outre.
   */
  readonly exceeded: readonly OrderQuoteExceededLimitView[];
  /**
   * Chaque ligne que **sa propre limite** ferme, et si celle qui saisit
   * peut la passer : « Limite dépassée — passer outre » ou « Ce produit ne se
   * commande plus pour ce jour ».
   */
  readonly closedByItemLimit: readonly OrderQuoteItemLimitLineView[];
  /**
   * La saisie de l'ÉQUIPE passe après l'heure limite parce que le plan attend
   * d'être arrêté à la main : l'écran dit qu'elle entre au plan, et qu'un
   * lien de paiement non réglé sera annulé à l'arrêt. Jamais servi au client.
   */
  readonly awaitingPlanArrest?: true;
}

/** Une limite de produit que la saisie passerait. */
export interface OrderQuoteExceededLimitView {
  readonly sku: string;
  /** Le délai de la limite, en jours avant la journée. */
  readonly daysBefore: number;
  /** `HH:mm`, à Paris. */
  readonly time: string;
  /** ISO 8601 : l'instant où elle est tombée pour cette journée. */
  readonly limitAt: string;
}

/**
 * Une ligne qu'une modification de l'équipe soumet et que sa limite de
 * produit ferme, avec cette limite. `exceedable` : la modification la fera
 * passer avec un motif (la case du produit, le droit, et une limite générale
 * ce jour-là qui ne ferme pas) ; faux, elle sera refusée tant qu'elle la garde.
 */
export interface OrderRevisionClosedItemLimitView extends OrderQuoteExceededLimitView {
  readonly exceedable: boolean;
}

/** Une ligne fermée par sa limite de produit. */
export interface OrderQuoteItemLimitLineView {
  readonly sku: string;
  /**
   * Le produit le permet, la personne en a le droit, et une limite générale
   * juge ce jour-là. Faux : la ligne ne se commande plus pour ce jour.
   */
  readonly exceedable: boolean;
}

export interface OrderQuoteView {
  readonly lines: readonly OrderQuoteLineView[];
  /**
   * L'heure limite du jour visé, ou `null` quand le devis n'en nomme aucun
   * (`requestedDeliveryDate` absent). Vue du **staff** seulement : le devis
   * client ({@link toCustomerQuote}) ne la porte pas.
   */
  readonly cutoff: OrderQuoteCutoffView | null;
  /**
   * Le sous-total **HT** des lignes résolues.
   *
   * Il s'arrête là volontairement : remise de retrait, frais de zone et TVA
   * dépendent d'un acheminement que l'estimation ne connaît pas. Les inventer
   * ici donnerait un total que la validation contredirait.
   */
  readonly subtotalCents: number;
}
