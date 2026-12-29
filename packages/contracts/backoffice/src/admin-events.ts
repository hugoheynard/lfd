import { billingAddressPayloadSchema, type BillingAddressPayload } from "@lfd/contracts";
import { z } from "zod";

import type { EventContactView, EventLineView } from "./admin-event-lines.js";
import type { EventPurchaseOrderView } from "./admin-event-purchase-orders.js";
import type { EventSupplyOrderView } from "./admin-event-supply.js";
import type { ManualQuoteState } from "./manual-quotes.js";

/**
 * **Les événements et leurs fiches de fonction** — le contrat des routes
 * `/admin/events` (`documentation/evenements/les-evenements.md`, § 4).
 *
 * Le contrat ne tient que la FORME : un nom vide, une date qui n'existe pas
 * (30 février) ou une fiche qui n'est pas un PDF sont refusés par le domaine,
 * avec un message qui dit quoi faire.
 */

/** **20 Mo** par fiche — copie de la borne du domaine ; un test tient la parité. */
export const EVENT_FUNCTION_SHEET_MAX_BYTES = 20 * 1024 * 1024;

/** Le champ multipart qui porte la fiche. */
export const EVENT_FUNCTION_SHEET_FIELD = "file";

const isoDay = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date attendue au format AAAA-MM-JJ");

/** Une borne de saisie, pas une règle : le domaine refuse le nom vide. */
const EVENT_NAME_MAX = 200;

/** La table : une fenêtre de dates facultative, bornes comprises. */
export const listEventsQuerySchema = z.object({
  from: isoDay().optional(),
  to: isoDay().optional(),
});
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;

/** « Créer un événement » : le popover. Sans `endDate`, l'événement dure un jour. */
export const createEventPayloadSchema = z.object({
  name: z.string().max(EVENT_NAME_MAX),
  /** Le premier jour. */
  date: isoDay(),
  /** Le dernier jour, compris. */
  endDate: isoDay().optional(),
});
export type CreateEventPayload = z.infer<typeof createEventPayloadSchema>;

/**
 * **Interne**, pour une de nos maisons et sans facture, ou **pour un client**.
 * `null` à la lecture : personne ne l'a encore dit.
 */
export const eventKindSchema = z.enum(["internal", "customer"]);
export type EventKind = z.infer<typeof eventKindSchema>;

/**
 * Le nom, les jours, ou les deux — au moins l'un. `date` seule déplace
 * l'événement en gardant sa durée ; `endDate` seule change son dernier jour.
 */
export const reviseEventPayloadSchema = z
  .object({
    name: z.string().max(EVENT_NAME_MAX).optional(),
    date: isoDay().optional(),
    endDate: isoDay().optional(),
    kind: eventKindSchema.optional(),
    /** L'entité qui organise, prise dans la liste des fournisseurs ; `null` la retire. */
    organizerId: z.string().min(1).nullable().optional(),
  })
  .refine((payload) => Object.values(payload).some((value) => value !== undefined), {
    message: "indiquer le nom, le type, l'organisateur, la date de début ou la date de fin",
  });
export type ReviseEventPayload = z.infer<typeof reviseEventPayloadSchema>;

/**
 * **Comment l'événement se règle.** `in_house` : le payeur est un de nos
 * comptes « maison », rien n'est facturé — imposé par le serveur, jamais un
 * choix. `account` et `link` ont le sens de la saisie de l'équipe ; `transfer`
 * est un virement convenu pour cet événement, sans crédit accordé au client.
 */
export const eventSettlementSchema = z.enum(["account", "link", "transfer", "in_house"]);
export type EventSettlement = z.infer<typeof eventSettlementSchema>;

/**
 * **L'acompte convenu** : une somme fixe en centimes TTC, ou un pourcentage
 * entier du total TTC. Il se note ; il ne s'encaisse ni ne se facture ici.
 */
export const eventDepositSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("amount"), amountCents: z.number().int().positive() }),
  z.object({ kind: z.literal("percent"), percent: z.number().int().min(1).max(100) }),
]);
export type EventDeposit = z.infer<typeof eventDepositSchema>;

/** Le retrait à un point, ou la livraison à une adresse : jamais les deux. */
export const eventFulfillmentPayloadSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("pickup"), pickupAddressId: z.string().min(1) }),
  z.object({ method: z.literal("delivery"), address: billingAddressPayloadSchema }),
]);
export type EventFulfillmentPayload = z.infer<typeof eventFulfillmentPayloadSchema>;

/**
 * **Le client et le règlement** d'un événement, communs à toutes ses commandes
 * (`documentation/evenements/les-evenements.md`, § 7). Remplace l'ensemble :
 * les deux se jugent ensemble, un client changé pouvant interdire un règlement.
 * Les noms ne s'envoient pas : le serveur les lit et les fige.
 */
export const setEventOrderTermsPayloadSchema = z.object({
  companyId: z.string().min(1),
  buyerUserId: z.string().min(1),
  settlement: eventSettlementSchema,
  /** `null` : pas d'acompte. Permis avec `transfer` et `link` seulement (le domaine le tient). */
  deposit: eventDepositSchema.nullable(),
});
export type SetEventOrderTermsPayload = z.infer<typeof setEventOrderTermsPayloadSchema>;

/**
 * Le devis libre rattaché à l'événement, qui couvre toutes ses commandes ;
 * `null` le détache (`les-evenements.md`, § 9).
 */
export const setEventQuotePayloadSchema = z.object({ quoteId: z.string().min(1).nullable() });
export type SetEventQuotePayload = z.infer<typeof setEventQuotePayloadSchema>;

/** Une borne de saisie, pas une règle : le domaine refuse le nom vide. */
const EVENT_ORDER_NAME_MAX = 120;

/**
 * **Une commande de l'événement** : ce qu'on remet, un jour, à un endroit
 * (`les-evenements.md`, § 8). Un ajout et une modification envoient l'ensemble.
 */
export const eventOrderPayloadSchema = z.object({
  name: z.string().max(EVENT_ORDER_NAME_MAX),
  /** Un jour de l'événement (le domaine le tient). */
  day: isoDay(),
  /** `HH:MM`, l'heure de Paris souhaitée ; `null` tant qu'elle n'est pas connue. */
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "heure attendue au format HH:MM")
    .nullable(),
  fulfillment: eventFulfillmentPayloadSchema,
});
export type EventOrderPayload = z.infer<typeof eventOrderPayloadSchema>;

/** Le champ multipart facultatif qui dit le jour d'une fiche déposée. */
export const EVENT_FUNCTION_SHEET_DAY_FIELD = "day";

/** Le dépôt d'une fiche : sans jour, le premier de l'événement. */
export const depositFunctionSheetFieldsSchema = z.object({ day: isoDay().optional() });
export type DepositFunctionSheetFields = z.infer<typeof depositFunctionSheetFieldsSchema>;

/** Changer le jour d'une fiche en vigueur. */
export const setFunctionSheetDayPayloadSchema = z.object({ day: isoDay() });
export type SetFunctionSheetDayPayload = z.infer<typeof setFunctionSheetDayPayloadSchema>;

/** L'acheminement relu, avec le nom du point au moment du geste. */
export type EventFulfillmentView =
  | { readonly method: "pickup"; readonly pickupAddressId: string; readonly pickupName: string }
  /** `address` vaut `null` une fois effacée avec le client sans compte : elle est à ressaisir. */
  | { readonly method: "delivery"; readonly address: BillingAddressPayload | null };

/** Le client et le règlement relus ; les noms sont ceux du dernier enregistrement. */
export interface EventOrderTermsView {
  readonly companyId: string;
  readonly companyName: string;
  readonly buyerUserId: string;
  readonly buyerName: string;
  readonly settlement: EventSettlement;
  readonly deposit: EventDeposit | null;
}

/** Une commande de l'événement, relue. */
export interface EventOrderView {
  readonly id: string;
  readonly name: string;
  /** `AAAA-MM-JJ`. */
  readonly day: string;
  /** `HH:MM`, ou `null` tant qu'elle n'est pas connue. */
  readonly time: string | null;
  readonly fulfillment: EventFulfillmentView;
  /** Ses lignes en vigueur, dans l'ordre de saisie. */
  readonly lines: readonly EventLineView[];
  /** À renvoyer en enregistrant les lignes. */
  readonly linesRevision: number;
  /** Ses bons, toutes versions : par fournisseur, la plus récente d'abord. */
  readonly purchaseOrders: readonly EventPurchaseOrderView[];
  /** La dernière commande passée à l'atelier, annulée comprise ; `null` : aucune. */
  readonly supplyOrder: EventSupplyOrderView | null;
}

/**
 * Le devis rattaché, tel que la comptabilité le dit à cet instant. Sans montant :
 * il se lit sur le devis, sous le droit des factures libres.
 */
export interface EventQuoteView {
  readonly id: string;
  readonly number: string;
  readonly state: ManualQuoteState;
}

/** Une ligne de la table. */
export interface EventSummaryView {
  readonly id: string;
  readonly name: string;
  /** `AAAA-MM-JJ`, le premier jour. */
  readonly date: string;
  /** Le dernier jour, compris : `date` pour un événement d'un jour. */
  readonly endDate: string;
  readonly applications: readonly string[];
  /** Les fiches en vigueur — les retirées ne comptent pas. */
  readonly functionSheetCount: number;
  /** Les commandes en vigueur. */
  readonly orderCount: number;
}

/** Une fiche de fonction en vigueur. */
export interface FunctionSheetView {
  readonly id: string;
  readonly fileName: string;
  /** `AAAA-MM-JJ` : le dossier de production où la fiche s'imprime. */
  readonly day: string;
  readonly sizeBytes: number;
  readonly uploadedBy: string;
  /** ISO 8601. */
  readonly uploadedAt: string;
}

/** L'entité qui organise, avec son nom d'aujourd'hui, archivée comprise. */
export interface EventOrganizerView {
  readonly id: string;
  readonly name: string;
}

/** Le détail d'un événement et ses fiches, dans l'ordre de dépôt. */
export interface EventDetailView {
  readonly id: string;
  readonly name: string;
  /** Le premier jour. */
  readonly date: string;
  /** Le dernier jour, compris : `date` pour un événement d'un jour. */
  readonly endDate: string;
  readonly applications: readonly string[];
  /** ISO 8601, ou `null` tant que l'événement est en vigueur. */
  readonly archivedAt: string | null;
  readonly functionSheets: readonly FunctionSheetView[];
  readonly kind: EventKind | null;
  /** Qui commande aux fournisseurs ; `null` tant que personne ne l'a dit. */
  readonly organizer: EventOrganizerView | null;
  /** `null` tant qu'aucun devis n'est rattaché. */
  readonly quote: EventQuoteView | null;
  /** `null` tant que personne n'a rempli le client. */
  readonly orderTerms: EventOrderTermsView | null;
  /** Le client sans compte, facturé hors de l'application ; `null` sinon. */
  readonly contact: EventContactView | null;
  /** Les commandes en vigueur, par jour puis par heure ; sans heure en dernier. */
  readonly orders: readonly EventOrderView[];
}

export interface EventOrderCreated {
  readonly id: string;
}

export interface EventCreated {
  readonly id: string;
}

export interface FunctionSheetUploaded {
  readonly id: string;
}
