import { z } from "zod";

import {
  billingAddressPayloadSchema,
  type BillingAddressPayload,
  type FulfillmentWindow,
  fulfillmentWindowSchema,
} from "./address.js";
import { cartAdjustmentSchema, type CartAdjustment } from "./cart-adjustment.js";
import type { DiscountLabelView } from "./discount-label.js";
import type { OrderFreeDeliveryView } from "./order-free-delivery.js";
import {
  type FulfillmentMethod,
  fulfillmentMethodSchema,
  type OrderOrigin,
  orderOriginSchema,
  type OrderRateAmounts,
  orderRatesAmountsSchema,
  type OrderTtcTerms,
  orderTtcTermsSchema,
  type PickupDiscountBaseView,
  type VatShareView,
  vatSharesSchema,
} from "./order.js";

/**
 * **Le bon de commande** — une pièce, plusieurs formats.
 *
 * Une seule feuille, qui porte un **mode d'acheminement** comme elle porte une
 * date. Le **bon de livraison** est une autre pièce depuis le lot E5a
 * (`delivery-note-sheet.ts`), construite sur le même principe d'audience.
 *
 * ## Deux axes, et il ne faut pas les confondre
 *
 * - **l'audience** — client, staff, atelier — décide de **ce qu'il y a dedans** ;
 * - **le format** — écran, papier A4, texte, courriel — décide de **comment
 *   c'est rendu**.
 *
 * Ce fichier ne porte que le premier. Le second est une stratégie de rendu qui
 * prend une feuille et n'en connaît que la forme.
 *
 * ## Pourquoi une union et non un objet à champs optionnels
 *
 * `AtelierSheet` **n'a pas de propriété `money`**. Pas `null`, pas à zéro :
 * absente. Un rendu qui écrirait `sheet.money` sur une feuille d'atelier ne
 * compile pas, et aucune relecture n'a à s'en souvenir. La règle « l'atelier ne
 * voit aucun montant » cesse d'être une consigne appliquée six fois pour devenir
 * une absence de champ — *inexprimable > refusé*.
 *
 * Même mécanique pour le reste : le SKU et la trace du prix n'existent que sur
 * les lignes qui y ont droit.
 *
 * ## Ce que la feuille NE porte PAS, volontairement
 *
 * **Le jeton de remise.** Il n'est pas ici, et c'est structurel : s'il l'était,
 * tout rendu recevant une feuille pourrait l'imprimer — y compris sur le papier
 * qui voyage dans le carton, où un coursier scannerait son propre colis. Le
 * gabarit du courriel le reçoit **en second argument** ; les rendus papier n'ont
 * qu'une feuille, et imprimer le secret y est une erreur de compilation.
 *
 * Voir `documentation/commandes/bon-et-pieces/architecture-bon-de-commande.md`.
 */

/** Qui lit cette feuille. C'est ce qui décide de ce qu'elle contient. */
export const sheetAudienceSchema = z.enum(["client", "staff", "atelier"]);
export type SheetAudience = z.infer<typeof sheetAudienceSchema>;

/**
 * **Qui appeler** en remettant. Le livreur sonne à une porte : il lui faut un nom
 * et un numéro, pas une raison sociale.
 *
 * `source` n'est pas décoratif. `order` = le contact **convenu sur la commande**,
 * ce que le client a vu à l'écran en validant. `holder` = à défaut, le détenteur
 * du compte : quelqu'un à qui parler, mais qui n'a pas forcément été prévenu — et
 * ça change ce qu'on dit en décrochant.
 *
 * `null` (le champ entier) = rien de convenu et pas de détenteur. La feuille le
 * **dit** alors : le livreur doit savoir qu'il part sans numéro, pas le
 * découvrir devant la porte.
 */
export const sheetContactSchema = z.object({
  source: z.enum(["order", "holder"]),
  name: z.string().min(1),
  /** Peut être vide : un détenteur sans téléphone reste un nom à demander. */
  phone: z.string(),
});
export interface SheetContact {
  readonly source: "order" | "holder";
  readonly name: string;
  readonly phone: string;
}

/**
 * **À qui** cette commande appartient — ce que le fournil cherche en premier sur
 * une pile de feuilles.
 *
 * Deux noms, et il en faut deux : l'**enseigne** est celle qui est peinte sur la
 * devanture et que le fournil connaît ; la **raison sociale** lève l'ambiguïté
 * entre deux enseignes voisines et c'est elle qui figure sur les papiers.
 *
 * Sur une commande **sans entreprise** (zéro friction), l'enseigne est vide et
 * `legalName` porte seul le nom de la personne : une feuille a toujours
 * quelqu'un à qui remettre, même quand ce n'est pas une société.
 */
export const sheetCustomerSchema = z.object({
  tradeName: z.string(),
  legalName: z.string().min(1),
});
export interface SheetCustomer {
  readonly tradeName: string;
  readonly legalName: string;
}

/**
 * L'acheminement **convenu**, aplati depuis la commande.
 *
 * La provenance de chaque valeur (`default` / `override`) n'est pas reprise :
 * elle explique une décision de composition à un commercial, elle n'a rien à
 * faire sur un papier qu'on lit pour préparer ou pour recevoir.
 */
export const sheetFulfillmentSchema = z.object({
  method: fulfillmentMethodSchema,
  /** L'adresse qui compte : livrée en coursier, le point de retrait sinon. */
  address: billingAddressPayloadSchema.nullable(),
  /**
   * Le point de retrait **nommé** (« Le Labo »), quand c'en est un et qu'il en
   * porte un. Distinct de l'adresse : on dit le nom au téléphone, on lit
   * l'adresse pour s'y rendre, et le libellé seul ne suffit à ni l'un ni l'autre.
   */
  pickupLabel: z.string().nullable(),
  window: fulfillmentWindowSchema.nullable(),
  contact: sheetContactSchema.nullable(),
  signatureRequired: z.boolean(),
});
export interface SheetFulfillment {
  readonly method: FulfillmentMethod;
  readonly address: BillingAddressPayload | null;
  readonly pickupLabel: string | null;
  readonly window: FulfillmentWindow | null;
  readonly contact: SheetContact | null;
  readonly signatureRequired: boolean;
}

/**
 * Les montants de la commande, **figés**. Rien ici ne se recalcule : la
 * résolution a eu lieu à la passation, et une seconde version de la vérité
 * finirait par contredire la facture.
 *
 * La TVA est un **total**, pas une ventilation par taux : la commande n'en
 * conserve pas le détail, et l'inventer sur une feuille serait affirmer un
 * découpage que personne n'a écrit.
 */
/**
 * **Le régime de règlement**, calculé une fois côté API
 * (`settlementRegimeOf`) et lu par chaque rendu au lieu d'être deviné :
 * `account` — un pro au compte, prélevé en fin de cycle ; `due` — un
 * règlement par carte attendu ou à reprendre ; `paid` — encaissé ; `free` —
 * total nul ; `shop_till` — notée au comptoir pour un particulier, à régler
 * à la caisse de la boutique : notre système ne sait jamais qu'elle est
 * payée ; `shop_till_prepaid` — déjà réglée à la caisse de la boutique,
 * rien à encaisser au retrait ; `third_party_app` — réglée par une application
 * tierce, qui tient la relation avec le client ; `billed_outside` — facturée
 * hors de l'application, sans rien dire du paiement ; `offered` — offerte par l'équipe, avec son motif : rien n'est dû,
 * rien n'est facturé (`la-commande-offerte.md`) ; `in_house` — une commande
 * interne d'un de nos restaurants (offre de nature `in_house`) : un `offered`
 * qui n'a pas d'offrant, dit « Commande interne » partout où l'autre dit
 * « offerte ». Un particulier n'est
 * jamais `account`.
 */
export const settlementRegimeSchema = z.enum([
  "paid",
  "due",
  "account",
  "free",
  "shop_till",
  "shop_till_prepaid",
  "third_party_app",
  "billed_outside",
  "offered",
  "in_house",
]);
export type SettlementRegime = z.infer<typeof settlementRegimeSchema>;

export const sheetMoneySchema = z.object({
  subtotalCents: z.number().int(),
  discountCents: z.number().int(),
  /** Ce qui a produit la remise — sans lui, on ne sait dire qu'un montant. */
  discountAdjustment: cartAdjustmentSchema.nullable(),
  /** Cf. {@link SheetMoney.discountLabel} — absent d'une feuille d'avant L8b. */
  discountLabel: z.object({ fr: z.string(), en: z.string(), it: z.string() }).optional(),
  /** Cf. {@link SheetMoney.discountLines} — absente : une seule ligne de remise. */
  discountLines: z
    .array(
      z.object({
        label: z.string().min(1),
        cents: z.number().int(),
        ttcCents: z.number().int().nullable(),
        labels: z.object({ fr: z.string(), en: z.string(), it: z.string() }).optional(),
      }),
    )
    .optional(),
  /** La part du bon de fidélité — absente d'une feuille d'avant le lot C, lue zéro. */
  voucherDiscountCents: z.number().int().default(0),
  deliveryFeeCents: z.number().int(),
  /** Cf. {@link SheetMoney.freeDelivery} — absente : rien d'offert. */
  freeDelivery: z
    .object({
      waivedCents: z.number().int(),
      waivedTtcCents: z.number().int().nullable(),
      label: z.object({ fr: z.string(), en: z.string(), it: z.string() }).optional(),
    })
    .optional(),
  lateFeeCents: z.number().int(),
  vatCents: z.number().int(),
  vatShares: vatSharesSchema.nullable(),
  /** Cf. {@link SheetMoney.pretaxCents}. */
  pretaxCents: z.number().int(),
  totalCents: z.number().int(),
  currency: z.string().min(1),
  settlement: settlementRegimeSchema,
  /** La commande a sa propre facture ; absente : la facture habituelle, ou une feuille d'avant ce champ. */
  separateInvoice: z.literal(true).optional(),
  /** Cf. {@link SheetMoney.pickupDiscountBase} — absente d'une feuille sans exclusion. */
  pickupDiscountBase: z
    .object({
      eligibleHtCents: z.number().int(),
      eligibleTtcCents: z.number().int().nullable(),
      excludedSkus: z.array(z.string().min(1)),
    })
    .optional(),
  ttcTerms: orderTtcTermsSchema.optional(),
  ttcByRate: orderRatesAmountsSchema.optional(),
});
/** Une remise de panier sur un papier : son libellé figé, son HT, son TTC (`exact_ht`). */
export interface SheetDiscountLine {
  readonly label: string;
  readonly cents: number;
  readonly ttcCents: number | null;
  /**
   * Le libellé figé dans les trois langues (lot M6) — l'e-mail le dit dans
   * la langue du destinataire. Absent : pas de libellé figé, ou un bon de
   * livraison (le papier n'écrit que `label`).
   */
  readonly labels?: DiscountLabelView | undefined;
}

export interface SheetMoney {
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly discountAdjustment: CartAdjustment | null;
  /**
   * Le libellé de la promotion panier figé sur la commande (L8b) — il nomme
   * la remise à la place de « Remise retrait <point> ». Absent : commande
   * d'avant, ou sans promotion.
   */
  readonly discountLabel?: DiscountLabelView | undefined;
  /**
   * **Une ligne par remise de panier** (plan des promotions, § 18.6, lot M4) —
   * présente seulement quand le papier en porte PLUSIEURS : chacune son
   * libellé figé en français (repli « Remise »), son montant HT, et son TTC
   * pour un papier composé en TTC. Absente : la ligne de remise d'hier, au
   * caractère près. Leur somme est {@link discountCents}.
   */
  readonly discountLines?: readonly SheetDiscountLine[] | undefined;
  /**
   * Le **bon de fidélité** imputé, HT — une ligne à part de la remise, jamais
   * fondue avec elle (plan des points, C7). `0` sans bon.
   */
  readonly voucherDiscountCents: number;
  readonly deliveryFeeCents: number;
  /**
   * La livraison offerte, recopiée de la commande ({@link OrderFreeDeliveryView}) :
   * deux lignes affichées qui s'annulent, jamais un terme du total —
   * `deliveryFeeCents` vaut 0. Absente : rien d'offert.
   */
  readonly freeDelivery?: OrderFreeDeliveryView | undefined;
  readonly lateFeeCents: number;
  readonly vatCents: number;
  /**
   * La TVA **par taux**, du plus bas au plus haut — « dont TVA 5,5 % ».
   *
   * **Recopiée de la commande, jamais dérivée.** Elle y est figée depuis le
   * 2026-09-07, comme le prix de chaque ligne : un bon de commande est archivé,
   * et un détail refabriqué après un changement de règle d'arrondi ne dirait
   * plus ce qui a été facturé.
   *
   * `null` = commande antérieure. Le document n'affiche alors qu'une ligne
   * « dont TVA », ce qui est vrai — plutôt qu'un détail reconstitué.
   *
   * Une part nulle n'y figure pas : « TVA 10 % — 0,00 € » fait douter du calcul.
   */
  readonly vatShares: readonly VatShareView[] | null;
  /**
   * **Le « Total HT » du papier**, calculé au serveur par `orderPretaxCents`
   * sur les montants qu'il porte : le HT commandé sur un bon de commande, le
   * HT **livré** sur un bon de livraison (plan L6). Lu, jamais recalculé.
   */
  readonly pretaxCents: number;
  readonly totalCents: number;
  readonly currency: string;
  /** Le régime de règlement — figé à la passation, cf. `settlementRegimeSchema`. */
  readonly settlement: SettlementRegime;
  /** La commande a sa propre facture : le pied de la feuille la cite au lieu de celle du mois. */
  readonly separateInvoice?: true | undefined;
  /**
   * L'assiette de la remise de retrait, **lue sur les lignes figées** de la
   * commande — présente seulement quand une remise s'applique et qu'une ligne
   * en est exclue. Le bon en tire « sur X € éligibles ».
   */
  readonly pickupDiscountBase?: PickupDiscountBaseView;
  /**
   * Les TTC des gestes d'une commande de particulier composée en TTC — le bon
   * public les écrit tels quels, au format du ticket (plan du centime, lot C3).
   * Absents : le bon les répartit depuis les HT, comme avant.
   */
  readonly ttcTerms?: OrderTtcTerms;
  /**
   * La part figée de chaque taux (HT, TVA, TTC) d'une commande composée en
   * TTC — le récapitulatif du ticket, lu et jamais recalculé.
   */
  readonly ttcByRate?: readonly OrderRateAmounts[];
}

/**
 * Ce que toute ligne porte : ce qu'on prépare et combien.
 *
 * Le nom est celui **figé à la commande**, pas celui du catalogue d'aujourd'hui.
 */
const lineCommonShape = {
  productName: z.string().min(1),
  quantity: z.number().int().positive(),
  /** Cf. {@link AtelierSheetLine.saleUnit}. */
  saleUnit: z.literal("weight").optional(),
} as const;

/** L'atelier : ce qu'on fabrique, et par quel SKU on le retrouve. Aucun prix. */
export const atelierSheetLineSchema = z.object({
  ...lineCommonShape,
  sku: z.string().min(1),
});
export interface AtelierSheetLine {
  readonly productName: string;
  /** Des pièces — ou des GRAMMES quand `saleUnit` vaut `weight`. */
  readonly quantity: number;
  /**
   * `weight` : la ligne se vend au poids, sa quantité compte des grammes, son
   * prix unitaire est au kilo, et elle se dit « 500 g », « 1,25 kg »
   * (`vente-au-poids.md`, P3). **Absent = à la pièce** : la feuille ne
   * l'écrit que pour une ligne au poids, si bien qu'une commande à la pièce se
   * rend au bit près comme avant.
   */
  readonly saleUnit?: "weight";
  readonly sku: string;
}

/**
 * Le client : ce qu'il paie, et les **libellés** des gestes tarifaires.
 *
 * 🔴 **Pas de nom d'étage.** `priceLabels` ne porte que le `label` d'un étage,
 * celui que le contrat déclare
 * **destiné au client** (« Promotion de rentrée »), jamais son `stage` ni son
 * `ruleId`. C'est une règle d'API avant d'être une règle d'écran : masquée au
 * rendu, la grille tarifaire resterait lisible dans l'onglet réseau, et trois
 * commandes empilées la reconstitueraient.
 */
export const clientSheetLineSchema = z.object({
  ...lineCommonShape,
  sku: z.string().min(1),
  unitPriceMillicents: z.number().int(),
  vatRate: z.number(),
  lineTotalCents: z.number().int(),
  unitPriceTtcCents: z.number().int().nullable(),
  lineTotalTtcCents: z.number().int().nullable(),
  priceLabels: z.array(z.string().min(1)),
  /** Cf. {@link ClientSheetLine.pickupDiscountEligible}. */
  pickupDiscountEligible: z.literal(false).optional(),
});
export interface ClientSheetLine {
  readonly productName: string;
  /** Des pièces — ou des grammes, cf. {@link AtelierSheetLine.saleUnit}. */
  readonly quantity: number;
  /** Cf. {@link AtelierSheetLine.saleUnit} — absent = à la pièce. */
  readonly saleUnit?: "weight";
  /**
   * ⚠️ **Le SKU est passé côté client le 2026-09-07**, sur décision explicite.
   *
   * Il en était volontairement absent — « un identifiant de maison ». Le bon de
   * commande dessiné le porte, dans une colonne à lui, et c'est ce dessin qui
   * fait foi. Ce qu'on accepte en le publiant : une référence d'article stable,
   * lisible par qui reçoit le document. Ce qu'on n'a PAS publié pour autant :
   * l'étage tarifaire, le prix d'entrée, le plancher — la grille reste hors
   * d'atteinte, et c'est elle que l'ancienne règle protégeait vraiment.
   */
  readonly sku: string;
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  readonly lineTotalCents: number;
  /**
   * Le prix d'UNE pièce **taxe comprise** — ou `null` quand il n'y en a pas à
   * montrer (commande professionnelle, ou antérieure à R3).
   *
   * 🔴 **Doublé, jamais substitué.** Le hors taxe reste à sa place : ce contrat
   * est déjà servi (`GET /orders/:id/bon`), et réécrire le sens d'un champ
   * qu'un front en ligne lit casserait un contrat en service (CLAUDE.md § 0).
   * C'est le geste de R2, repris tel quel — le document reçoit les deux
   * assiettes et n'en imprime qu'une.
   */
  readonly unitPriceTtcCents: number | null;
  /** Le total de la ligne taxe comprise — `null` aux mêmes deux conditions. */
  readonly lineTotalTtcCents: number | null;
  readonly priceLabels: readonly string[];
  /**
   * `false` quand la remise de retrait ne couvrait pas la ligne (figé à la
   * passation) — le bon la marque d'un astérisque. Absent sinon.
   */
  readonly pickupDiscountEligible?: false;
}

/**
 * Le staff : tout ce que voit le client, plus **de quoi répondre au téléphone**.
 *
 * `entryPriceMillicents` est le tarif d'entrée quand il diffère du facturé —
 * `null` quand aucune règle n'a joué **ou** quand la ligne ne porte pas de
 * trace. Les deux se rendent pareil (il n'y a rien à barrer), et l'absence n'est
 * jamais remplacée par le prix facturé : ce serait affirmer « aucune
 * altération » sur les seules commandes qu'on ne peut plus vérifier.
 *
 * `floored` dit qu'une limite a **relevé** le prix — le signe qu'une règle n'a
 * pas produit son effet, et exactement ce qu'un client remarque avant nous.
 */
export const staffSheetLineSchema = clientSheetLineSchema.extend({
  entryPriceMillicents: z.number().int().nullable(),
  floored: z.boolean(),
});
export interface StaffSheetLine extends ClientSheetLine {
  readonly entryPriceMillicents: number | null;
  readonly floored: boolean;
}

/**
 * Ce que toute feuille porte, quelle que soit son audience.
 *
 * `issuedAt` et `revision` ne sont **pas** décoratifs : ils identifient le
 * tirage. `issuedAt` est l'instant où la **révision est devenue vraie** — la
 * passation pour `revision: 0`, l'avenant ensuite — et non l'instant du rendu.
 * C'est ce qui rend deux rendus de la même révision **identiques au bit près**,
 * donc le rangement en R2 idempotent sans verrou. Un `clock.now()` au rendu
 * casserait cette propriété sans rien afficher de faux.
 */
const sheetCommonShape = {
  orderId: z.string().min(1),
  /** La référence humaine, `CMD-4812`. C'est elle que le QR d'atelier encode. */
  reference: z.string().min(1),
  placedAt: z.string().min(1),
  requestedFor: z.string().nullable(),
  fulfillment: sheetFulfillmentSchema,
  note: z.string(),
  /**
   * La note de l'adresse livrée (« sonner au 2 »), figée à la passation.
   * Absente d'une commande passée avant qu'on la fige ; `""` quand l'adresse
   * n'en a pas. Le client la lit aussi : c'est son adresse.
   */
  addressNote: z.string().optional(),
  /**
   * Par quelle porte la commande est entrée. Le client le voit aussi, et c'est
   * voulu : « saisie par l'équipe » explique une commande qu'il ne se souvient
   * pas d'avoir passée.
   */
  origin: orderOriginSchema,
  issuedAt: z.string().min(1),
  /** Nombre d'avenants appliqués depuis la passation. `0` = la commande d'origine. */
  revision: z.number().int().nonnegative(),
  /**
   * La référence de commande donnée par le client (son bon de commande),
   * `null` sans référence. Le client la cherche pour rapprocher nos papiers
   * de son bon ; elle ne remplace jamais `reference`.
   */
  externalOrderNumber: z.string().min(1).nullable(),
} as const;

interface SheetCommon {
  readonly orderId: string;
  readonly reference: string;
  readonly placedAt: string;
  readonly requestedFor: string | null;
  readonly fulfillment: SheetFulfillment;
  readonly note: string;
  readonly addressNote?: string | undefined;
  readonly origin: OrderOrigin;
  readonly issuedAt: string;
  readonly revision: number;
  readonly externalOrderNumber: string | null;
}

/**
 * La feuille du fournil. **Aucune propriété monétaire** — pas même absente.
 *
 * Elle porte le **client**, et c'est ce qui la rend utilisable : « celui qui
 * prépare cherche d'abord le client, celui qui charge cherche l'adresse ». Une
 * feuille d'atelier anonyme est une feuille qu'on ne peut pas poser sur la
 * bonne pile.
 */
export const atelierSheetSchema = z.object({
  ...sheetCommonShape,
  audience: z.literal("atelier"),
  customer: sheetCustomerSchema,
  lines: z.array(atelierSheetLineSchema),
});
export interface AtelierSheet extends SheetCommon {
  readonly audience: "atelier";
  readonly customer: SheetCustomer;
  readonly lines: readonly AtelierSheetLine[];
}

/**
 * **Le bon d'un pro, ou le bon « public »** (plan
 * `documentation/commandes/bon-et-pieces/architecture-bon-de-commande.md`, Hugo, 2026-10-09).
 *
 * `public` = une commande **sans société** (`companyId === null`), y compris
 * la commande personnelle d'un pro : c'est un achat de particulier, réglé à la
 * commande. Le bon public ne montre ni référence d'article ni hors taxe — un
 * particulier lit un prix taxe comprise. `pro` garde le dessin du bureau.
 *
 * Un champ et non une nouvelle audience : le bon reste celui du client, et
 * c'est le même document sous la même route.
 */
export const sheetVariantSchema = z.enum(["pro", "public"]);
export type SheetVariant = z.infer<typeof sheetVariantSchema>;

/**
 * La feuille du client : son engagement, dans ses mots.
 *
 * 🔴 **Elle porte `customer` depuis le 2026-09-07**, et ce paragraphe disait
 * l'inverse : « un bon de commande qu'on vous tend n'a pas à vous dire qui vous
 * êtes ». L'argument tenait pour un papier qu'on tend au comptoir, la main dans
 * la main. Il ne tient plus pour un PDF : ce document part par courriel, se
 * range dans un dossier comptable, se transmet à un tiers — et un document sans
 * destinataire n'y est plus classable. Le dessin de référence le porte, et c'est
 * lui qui fait foi.
 *
 * ⚠️ Ce que la référence montre et que NOUS n'avons pas : un numéro de compte
 * client (« Compte C-0148 »). Aucune table n'en porte. La ligne est donc absente
 * plutôt qu'inventée — un identifiant fabriqué pour remplir un dessin devient un
 * identifiant que quelqu'un finit par citer au téléphone.
 */
export const clientSheetSchema = z.object({
  ...sheetCommonShape,
  audience: z.literal("client"),
  customer: sheetCustomerSchema,
  variant: sheetVariantSchema,
  customerPhone: z.string().nullable(),
  lines: z.array(clientSheetLineSchema),
  money: sheetMoneySchema,
});
export interface ClientSheet extends SheetCommon {
  readonly audience: "client";
  readonly customer: SheetCustomer;
  /** Pro ou public — dérivé de la commande, jamais deviné au rendu. */
  readonly variant: SheetVariant;
  /**
   * Le téléphone de l'**acheteur** (le client qui a passé la commande, pas le
   * staff qui l'a saisie pour lui), lu à la construction de la feuille.
   * `null` sur un bon pro — son bloc client nomme une société —, et `null`
   * quand l'acheteur n'en a pas déclaré : jamais une valeur inventée.
   */
  readonly customerPhone: string | null;
  readonly lines: readonly ClientSheetLine[];
  readonly money: SheetMoney;
}

/** La même, **augmentée** — c'est la promesse d'un seul composant à trois lectures. */
export const staffSheetSchema = z.object({
  ...sheetCommonShape,
  audience: z.literal("staff"),
  customer: sheetCustomerSchema,
  lines: z.array(staffSheetLineSchema),
  money: sheetMoneySchema,
});
export interface StaffSheet extends SheetCommon {
  readonly audience: "staff";
  readonly customer: SheetCustomer;
  readonly lines: readonly StaffSheetLine[];
  readonly money: SheetMoney;
}

/**
 * Le bon de commande, toutes audiences. Discriminé par `audience` : un rendu qui
 * veut un montant doit **prouver** qu'il n'est pas devant une feuille d'atelier.
 */
export const orderSheetSchema = z.discriminatedUnion("audience", [
  atelierSheetSchema,
  clientSheetSchema,
  staffSheetSchema,
]);
export type OrderSheet = AtelierSheet | ClientSheet | StaffSheet;

/** Les feuilles qui portent des montants — le type que prend un rendu chiffré. */
export type PricedSheet = ClientSheet | StaffSheet;
