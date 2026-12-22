import { z } from "zod";

import { lineOptionMentionSchema, type LineOptionMention } from "@lfd/contracts";
import {
  sheetContactSchema,
  sheetCustomerSchema,
  sheetFulfillmentSchema,
  sheetMoneySchema,
  sheetVariantSchema,
  type SheetContact,
  type SheetCustomer,
  type SheetFulfillment,
  type SheetMoney,
  type SheetVariant,
} from "@lfd/contracts";

/**
 * **Le bon de livraison imprimé** — une pièce, trois lecteurs (plan
 * plan E5a (`documentation/commandes/bon-de-livraison.md`), § 1 ;
 * plan-cadre `plan-commande-bon-de-livraison-facture.md`, § 10).
 *
 * Chiffré ou non, ce n'est pas un réglage : **c'est le lecteur qui décide**,
 * sur le modèle du bon de commande (`order-sheet.ts`). Le papier qui voyage
 * avec la marchandise — colisage, livreur, personne qui réceptionne — est le
 * BL **de transport** ; le client et sa comptabilité lisent le BL **client** ;
 * l'équipe lit le BL **équipe**.
 *
 * `CarrierNote` **n'a pas de propriété `money`**, et ses lignes n'ont aucun
 * prix : un rendu qui écrirait un montant sur le papier du carton ne compile
 * pas. Même mécanique qu'`AtelierSheet` — *inexprimable > refusé*. Les trois
 * rendus sont le même BL : les prix restent en base, recopiés de la commande.
 */

/** Le cycle d'un BL, tel que l'équipe le lit. */
export const deliveryNoteStatusSchema = z.enum(["planned", "prepared", "handed_over", "voided"]);
export type DeliveryNoteStatusView = z.infer<typeof deliveryNoteStatusSchema>;

/** Qui lit ce BL. */
export const deliveryNoteAudienceSchema = z.enum(["carrier", "client", "staff"]);
export type DeliveryNoteAudience = z.infer<typeof deliveryNoteAudienceSchema>;

/**
 * Ce que tout BL porte. `issuedAt` est l'instant du dernier pas du BL (remis,
 * sinon préparé, sinon prévu), pas celui du rendu : deux rendus du même état
 * sont identiques.
 */
const noteCommonShape = {
  /** `BL-1042-1`. */
  number: z.string().min(1),
  orderId: z.string().min(1),
  /** Le rappel de la commande, `ORD-…`. */
  orderReference: z.string().min(1),
  orderPlacedAt: z.string().min(1),
  requestedFor: z.string().nullable(),
  /** Jour de réception `AAAA-MM-JJ`, `null` tant que le BL n'est pas remis. */
  receivedOn: z.string().nullable(),
  customer: sheetCustomerSchema,
  fulfillment: sheetFulfillmentSchema,
  note: z.string(),
  /** Cf. {@link NoteCommon.addressNote}. */
  addressNote: z.string().min(1).optional(),
  issuedAt: z.string().min(1),
  /** Cf. {@link NoteCommon.externalOrderNumber}. */
  externalOrderNumber: z.string().min(1).optional(),
} as const;

interface NoteCommon {
  readonly number: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly orderPlacedAt: string;
  readonly requestedFor: string | null;
  readonly receivedOn: string | null;
  readonly customer: SheetCustomer;
  readonly fulfillment: SheetFulfillment;
  readonly note: string;
  /**
   * La note de l'adresse livrée, figée sur la commande à la passation.
   * **Absente = aucune** : un BL dont la commande n'en porte pas, et ses
   * versions figées, se rendent au bit près sans elle.
   */
  readonly addressNote?: string;
  readonly issuedAt: string;
  /**
   * La référence de commande donnée par le client — lue sur la commande, pas
   * recopiée par le bon : une correction la change sur le bon courant, et la
   * version du bon monte (`reference-de-commande-du-client.md`, § 4).
   * **Absente = aucune**, comme `options` : un BL sans référence, et toute
   * version figée avant elle, se rend au bit près comme avant.
   */
  readonly externalOrderNumber?: string;
}

/**
 * Une ligne de transport : ce qu'on remet et combien. Une ligne à zéro est
 * recopiée par le BL (« livré = Σ des BL ») ; la quantité est donc ≥ 0.
 */
export const carrierNoteLineSchema = z.object({
  sku: z.string().min(1),
  productName: z.string().min(1),
  quantity: z.number().int().nonnegative(),
  /** Cf. {@link CarrierNoteLine.saleUnit}. */
  saleUnit: z.literal("weight").optional(),
  /** Cf. {@link CarrierNoteLine.options}. */
  options: z.array(lineOptionMentionSchema).optional(),
});
export interface CarrierNoteLine {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces — ou des GRAMMES quand `saleUnit` vaut `weight`. */
  readonly quantity: number;
  /**
   * `weight` : la ligne se vend au poids et se dit « 500 g », « 1,25 kg »
   * (`vente-au-poids.md`, P5). **Absent = à la pièce**, comme sur le bon
   * de commande (`AtelierSheetLine.saleUnit`) : un BL à la pièce se rend au bit
   * près comme avant.
   */
  readonly saleUnit?: "weight";
  /**
   * Les options de la ligne (« dont 2 tranchés »,
   * `plan-options-de-commande.md`, § 3.4), **plafonnées à ce qui part** ;
   * au poids, elles suivent la ligne entière. **Absent = aucune** : un BL
   * sans option se rend au bit près comme avant.
   */
  readonly options?: readonly LineOptionMention[];
}

/** Une ligne chiffrée, recopiée de la commande. */
export const clientNoteLineSchema = carrierNoteLineSchema.extend({
  unitPriceMillicents: z.number().int(),
  vatRate: z.number(),
  lineTotalCents: z.number().int(),
  unitPriceTtcCents: z.number().int().nullable(),
  lineTotalTtcCents: z.number().int().nullable(),
  pickupDiscountEligible: z.literal(false).optional(),
  /** Cf. {@link ClientNoteLine.priceMentions}. */
  priceMentions: z.array(z.string().min(1)).min(1).optional(),
});
export interface ClientNoteLine extends CarrierNoteLine {
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  readonly lineTotalCents: number;
  /** `null` pour un pro ou une commande d'avant R3 — jamais calculé. */
  readonly unitPriceTtcCents: number | null;
  readonly lineTotalTtcCents: number | null;
  /** `false` quand la remise de retrait ne couvrait pas la ligne ; absent sinon. */
  readonly pickupDiscountEligible?: false;
  /**
   * Ce que le papier dit du prix sous la ligne d'un article à geste
   * commercial — la promotion avec sa part, puis le geste (« Printemps -12 % »,
   * « Geste commercial -50 % »). **Absent = rien à dire** : toute autre ligne,
   * et tout BL figé avant, se rend au bit près comme avant.
   */
  readonly priceMentions?: readonly string[];
}

/**
 * **Ce que le livreur doit savoir avant de sonner**, en livraison seulement :
 * ce que la fiche de commande du fournil dit, résolu par les mêmes règles.
 */
export interface CarrierDelivery {
  /** Le contact de la commande, sinon le détenteur du compte ; `null` : personne à appeler. */
  readonly contact: SheetContact | null;
  /** « 14:00 – 16:00, le lendemain » : le contenant à récupérer ; `null` : aucun. */
  readonly cratePickup: string | null;
}

/** Le BL de transport. **Aucune propriété monétaire** — pas même absente. */
export const carrierNoteSchema = z.object({
  ...noteCommonShape,
  audience: z.literal("carrier"),
  delivery: z
    .object({
      contact: sheetContactSchema.nullable(),
      cratePickup: z.string().min(1).nullable(),
    })
    .optional(),
  lines: z.array(carrierNoteLineSchema),
});
export interface CarrierNote extends NoteCommon {
  readonly audience: "carrier";
  readonly lines: readonly CarrierNoteLine[];
  /** Absent : un retrait, ou une commande dont ces faits n'ont pas été lus. */
  readonly delivery?: CarrierDelivery;
}

const clientNoteShape = {
  ...noteCommonShape,
  variant: sheetVariantSchema,
  customerPhone: z.string().nullable(),
  lines: z.array(clientNoteLineSchema),
  money: sheetMoneySchema,
} as const;

/** Le BL client : chiffré, pro (HT) ou public (TTC) comme le bon de commande. */
export const clientNoteSchema = z.object({ ...clientNoteShape, audience: z.literal("client") });
export interface ClientNote extends NoteCommon {
  readonly audience: "client";
  readonly variant: SheetVariant;
  readonly customerPhone: string | null;
  readonly lines: readonly ClientNoteLine[];
  /** Les totaux recopiés sur le BL (E4a) — jamais recalculés. */
  readonly money: SheetMoney;
}

/**
 * Le BL de l'équipe : le client, plus l'état et ses dates.
 *
 * `money` y est `null` sur un BL écrit avant E4a et resté sans en-tête — un BL
 * annulé avant E4a ne se complète jamais (`completeTermsFrom` le refuse).
 * L'équipe le voit quand même dans la liste ; seul le PDF chiffré est refusé.
 */
export const staffNoteSchema = z.object({
  ...clientNoteShape,
  money: sheetMoneySchema.nullable(),
  audience: z.literal("staff"),
  status: deliveryNoteStatusSchema,
  plannedAt: z.string().min(1),
  preparedAt: z.string().nullable(),
  handedOverAt: z.string().nullable(),
  voidedAt: z.string().nullable(),
  reprintNeeded: z.boolean(),
});
export interface StaffNote extends Omit<ClientNote, "audience" | "money"> {
  readonly audience: "staff";
  readonly money: SheetMoney | null;
  readonly status: DeliveryNoteStatusView;
  readonly plannedAt: string;
  readonly preparedAt: string | null;
  readonly handedOverAt: string | null;
  readonly voidedAt: string | null;
  /**
   * **Le papier ne dit plus le contenu** (plan E6, § 14) : le BL a été
   * imprimé, puis ses lignes, ses montants ou la référence de commande du
   * client ont changé. Calculé par le
   * serveur ; jamais imprimé = `false`. L'écran dit alors « réimprimez-le ».
   */
  readonly reprintNeeded: boolean;
}

/**
 * Pourquoi une version d'un BL est née (`documentation/commandes/reliquat/reliquat.md`, § 7) : `born`,
 * le bon naît ; `departure_decided`, un départ incomplet est décidé ;
 * `replanned`, toute autre réécriture ; `corrected_after_handover`, le livré
 * d'un bon remis est corrigé après coup (`le-pointage-et-les-rattrapages.md`) ;
 * `external_number_corrected`, la référence de commande du client est
 * corrigée sur une commande qui a déjà son bon. 🔴 Valeurs écrites en
 * base : elles ne se renomment pas.
 */
export const deliveryNoteVersionCauseSchema = z.enum([
  "born",
  "departure_decided",
  "replanned",
  "corrected_after_handover",
  "external_number_corrected",
]);
export type DeliveryNoteVersionCause = z.infer<typeof deliveryNoteVersionCauseSchema>;

/** Une version figée d'un BL : son numéro de contenu, sa cause, son instant ISO. */
export interface DeliveryNoteVersionView {
  readonly version: number;
  readonly cause: DeliveryNoteVersionCause;
  readonly recordedAt: string;
}

/**
 * Un BL dans la liste de la fiche commande (`GET admin/orders/:id/delivery-notes`) :
 * le BL de l'équipe, et ses versions figées, dans l'ordre. Le PDF d'une
 * version : `…/delivery-notes/:number/editions/:edition/client.pdf` — ce
 * n'est pas une impression.
 *
 * `originKept` : la version 1 est conservée. Faux pour un bon né avant le
 * 2026-11-25 : l'écran dit « version d'origine non conservée ».
 */
export interface AdminDeliveryNoteView extends StaffNote {
  readonly versions: readonly DeliveryNoteVersionView[];
  readonly originKept: boolean;
}

/** Le BL, tous lecteurs. Un rendu qui veut un montant doit prouver qu'il n'est pas devant un BL de transport. */
export const deliveryNoteSheetSchema = z.discriminatedUnion("audience", [
  carrierNoteSchema,
  clientNoteSchema,
  staffNoteSchema,
]);
export type DeliveryNoteSheet = CarrierNote | ClientNote | StaffNote;
