import type {
  SheetCustomer,
  SheetDiscountLine,
  SheetFulfillment,
  SheetMoney,
  SheetVariant,
  VatShareView,
} from "@lfd/contracts";
import type {
  CarrierNote,
  CarrierNoteLine,
  ClientNote,
  ClientNoteLine,
  StaffNote,
} from "@lfd/backoffice-contracts";
import { orderPretaxCents } from "@lfd/money";

import type { OrderCarrierFacts } from "../../../orders/domain/ports/order-carrier-facts.reader.js";
import { pickupDiscountBaseOf } from "../../../orders/domain/services/pickup-discount-base.js";
import { carrierDeliveryOf } from "./carrier-delivery.js";
import { reprintNeededOf, type DeliveryNoteState } from "../entities/delivery-note.js";
import { DeliveryNoteWithoutTermsError } from "../errors/delivery-note-errors.js";
import type {
  DeliveryNoteLineOption,
  DeliveryNoteLineState,
} from "../value-objects/delivery-note-line.js";
import type {
  DeliveryNoteTerms,
  DeliveryNoteTtcTerms,
  FrozenJson,
} from "../value-objects/delivery-note-terms.js";

/**
 * **La projection d'un bon de livraison, par lecteur** (plan
 * plan E5a (`documentation/commandes/bon-de-livraison.md`), § 1).
 *
 * Trois fonctions nommées, jamais un aiguilleur `noteOf(note, audience)` : la
 * route qui recevrait l'audience en paramètre laisserait le demandeur choisir
 * s'il lit les prix — ce que le bon de commande a déjà écarté
 * (`orders/domain/services/order-sheet.ts`).
 *
 * Pures : ni horloge, ni port. Le BL fournit ce qu'il porte (numéro, lignes,
 * totaux, état) ; la commande fournit ce que le BL ne recopie pas (le client,
 * l'acheminement, la note) par {@link DeliveryNoteOrderHead}.
 */

/** Ce que la commande dit du BL : qui, où, quand. Aucun montant. */
export interface DeliveryNoteOrderHead {
  readonly orderId: string;
  readonly reference: string;
  readonly placedAt: string;
  readonly requestedFor: string | null;
  readonly customer: SheetCustomer;
  readonly fulfillment: SheetFulfillment;
  readonly note: string;
  /** La note de l'adresse figée sur la commande, `""` sans consignes. */
  readonly addressNote: string;
  /** La référence de commande donnée par le client, `null` sans référence. */
  readonly externalOrderNumber: string | null;
}

/**
 * Ce que le BL client lit de plus sur la commande : la variante, le téléphone
 * du particulier, et les métadonnées de ses montants que le BL ne recopie pas
 * (le geste de remise, la devise, le régime, l'assiette de la remise de retrait).
 */
export interface DeliveryNoteOrderBilling {
  readonly variant: SheetVariant;
  readonly customerPhone: string | null;
  readonly money: Pick<
    SheetMoney,
    | "discountAdjustment"
    | "discountLabel"
    | "discountLines"
    | "currency"
    | "settlement"
    | "pickupDiscountBase"
    | "freeDelivery"
  >;
}

/** La part d'une remise sur ce bon, avec le libellé figé de la remise (`null` sans libellé). */
export interface NoteDiscountPartView {
  readonly label: string | null;
  readonly amountCents: number;
  readonly amountTtcCents: number | null;
}

/** Le libellé d'une remise sans libellé figé (plan des promotions, § 18.4). */
export const DISCOUNT_FALLBACK_LABEL = "Remise";

/**
 * Les lignes de remise du bon, une par part (`delivery_note_discounts`, dans
 * l'ordre des rangs) — seulement s'il en porte PLUSIEURS : une seule remise
 * garde la ligne d'hier, son libellé de point et d'assiette compris.
 */
function discountLinesOf(
  parts: readonly NoteDiscountPartView[],
): Pick<SheetMoney, "discountLines"> {
  if (parts.length < 2) {
    return {};
  }
  const discountLines: SheetDiscountLine[] = parts.map((part) => ({
    label: part.label ?? DISCOUNT_FALLBACK_LABEL,
    cents: part.amountCents,
    ttcCents: part.amountTtcCents,
  }));
  return { discountLines };
}

/** L'instant du dernier pas du BL — pas celui du rendu. */
function issuedAtOf(note: DeliveryNoteState): string {
  return (note.handedOverAt ?? note.preparedAt ?? note.plannedAt).toISOString();
}

function commonOf(note: DeliveryNoteState, head: DeliveryNoteOrderHead) {
  return {
    number: note.number,
    orderId: head.orderId,
    orderReference: head.reference,
    orderPlacedAt: head.placedAt,
    requestedFor: head.requestedFor,
    receivedOn: note.receivedOn,
    customer: head.customer,
    fulfillment: head.fulfillment,
    note: head.note,
    // Écrite seulement quand il y en a une, comme la référence ci-dessous.
    ...(head.addressNote === "" ? {} : { addressNote: head.addressNote }),
    issuedAt: issuedAtOf(note),
    // Écrite seulement quand il y en a une : un BL sans référence, et ses
    // versions figées, se rendent au bit près comme avant.
    ...(head.externalOrderNumber === null ? {} : { externalOrderNumber: head.externalOrderNumber }),
  };
}

function carrierLineOf(line: DeliveryNoteLineState): CarrierNoteLine {
  return {
    sku: line.sku,
    productName: line.productName,
    quantity: line.quantity,
    // Écrite pour le poids seul, comme sur le bon de commande : un BL à la
    // pièce se rend au bit près comme avant (P5).
    ...(line.saleUnit === "weight" ? { saleUnit: "weight" as const } : {}),
    // Écrites seulement quand il y en a (`plan-options-de-commande.md`, § 3.4).
    ...((line.optionChoices ?? []).length === 0
      ? {}
      : {
          options: [...(line.optionChoices ?? [])]
            .sort((a, b) => a.position - b.position)
            .map(({ groupName, choiceLabel, quantity }) => ({ groupName, choiceLabel, quantity })),
        }),
  };
}

/**
 * Les lignes du papier sans prix, **une par article** : un bon à gestes
 * commerciaux en porte plusieurs du même, une par prix, que rien n'y
 * distinguerait. Quantités et options s'additionnent, dans l'ordre du bon.
 */
function carrierLinesOf(lines: readonly DeliveryNoteLineState[]): readonly CarrierNoteLine[] {
  const bySku = new Map<string, DeliveryNoteLineState>();
  for (const line of lines) {
    const before = bySku.get(line.sku);
    bySku.set(line.sku, before === undefined ? line : withLineAdded(before, line));
  }
  return [...bySku.values()].map(carrierLineOf);
}

function withLineAdded(
  line: DeliveryNoteLineState,
  added: DeliveryNoteLineState,
): DeliveryNoteLineState {
  const options = new Map<string, DeliveryNoteLineOption>();
  for (const option of [...(line.optionChoices ?? []), ...(added.optionChoices ?? [])]) {
    const key = JSON.stringify([option.group, option.choice]);
    const quantity = (options.get(key)?.quantity ?? 0) + option.quantity;
    options.set(key, { ...option, quantity });
  }
  return {
    ...line,
    quantity: line.quantity + added.quantity,
    optionChoices: [...options.values()],
  };
}

function clientLineOf(line: DeliveryNoteLineState): ClientNoteLine {
  return {
    ...carrierLineOf(line),
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    lineTotalCents: line.lineTotalCents,
    unitPriceTtcCents: line.unitPriceTtcCents,
    lineTotalTtcCents: line.lineTotalTtcCents,
    ...(line.pickupDiscountEligible === false ? { pickupDiscountEligible: false as const } : {}),
  };
}

function isVatShare(value: FrozenJson): value is { rate: number; amountCents: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "rate" in value &&
    "amountCents" in value &&
    typeof value["rate"] === "number" &&
    Number.isSafeInteger(value["amountCents"])
  );
}

/**
 * La TVA par taux, lue dans la valeur recopiée telle quelle (E4a). Une forme
 * qu'on ne reconnaît pas rend `null` : le papier dit alors « dont TVA » au
 * total, ce qui est vrai, plutôt qu'un détail deviné.
 */
export function vatSharesOf(frozen: FrozenJson | null): readonly VatShareView[] | null {
  if (frozen === null || !Array.isArray(frozen)) {
    return null;
  }
  const shares: readonly FrozenJson[] = frozen;
  return shares.every(isVatShare)
    ? shares.filter(isVatShare).map((s) => ({ rate: s.rate, amountCents: s.amountCents }))
    : null;
}

/**
 * Les montants **du BL**, recopiés de sa commande à la prévision (E4a).
 *
 * @throws {DeliveryNoteWithoutTermsError} le BL est antérieur à E4a et n'a pas encore son en-tête.
 */
function moneyOf(
  note: DeliveryNoteState,
  billing: DeliveryNoteOrderBilling,
  parts: readonly NoteDiscountPartView[],
): SheetMoney {
  if (note.terms === null) {
    throw new DeliveryNoteWithoutTermsError(note.number);
  }
  return moneyFrom({ terms: note.terms, lines: note.lines }, billing, parts);
}

/**
 * **La livraison offerte suit le port** : elle s'écrit sur le BL, qui porte
 * le frais de livraison de la commande. Le franco s'est jugé sur le panier
 * commandé, une fois : la ligne recopie ce que la commande a figé.
 * Affichée seulement : aucun montant du BL n'en dépend.
 */
function freeDeliveryOf(
  freeDelivery: SheetMoney["freeDelivery"],
): Pick<SheetMoney, "freeDelivery"> {
  return freeDelivery === undefined ? {} : { freeDelivery };
}

/**
 * « sur X € éligibles » : l'assiette de CE qui est livré, par la règle même de
 * la commande. Absente quand la commande n'en dit pas.
 */
function pickupDiscountBaseOn(
  lines: readonly DeliveryNoteLineState[],
  ordered: SheetMoney["pickupDiscountBase"],
): Pick<SheetMoney, "pickupDiscountBase"> {
  if (ordered === undefined) {
    return {};
  }
  const base = pickupDiscountBaseOf(
    true,
    lines.map((line) => ({
      sku: line.sku,
      lineTotalCents: line.lineTotalCents,
      lineTotalTtcCents: line.lineTotalTtcCents,
      eligible: line.pickupDiscountEligible ?? true,
    })),
  );
  return base === null ? {} : { pickupDiscountBase: base };
}

/**
 * Le détail des remises de la commande, pour un BL sans parts à lui : seulement
 * s'il fait le montant de CE bon — sur un bon corrigé, il n'en est plus le détail.
 */
function orderDiscountLinesOn(
  terms: DeliveryNoteTerms,
  ordered: SheetMoney["discountLines"],
): Pick<SheetMoney, "discountLines"> {
  const sum = (ordered ?? []).reduce((total, line) => total + line.cents, 0);
  return ordered === undefined || sum !== terms.discountCents ? {} : { discountLines: ordered };
}

function moneyFrom(
  {
    terms,
    lines,
  }: { readonly terms: DeliveryNoteTerms; readonly lines: DeliveryNoteState["lines"] },
  billing: DeliveryNoteOrderBilling,
  parts: readonly NoteDiscountPartView[],
): SheetMoney {
  // Champ par champ, jamais un étalement : l'appelant passe la feuille entière de
  // la commande, et ses montants recouvriraient ceux du BL sans que le type le voie.
  const { discountAdjustment, discountLabel, currency, settlement } = billing.money;
  return {
    subtotalCents: terms.subtotalCents,
    discountCents: terms.discountCents,
    voucherDiscountCents: terms.voucherDiscountCents,
    deliveryFeeCents: terms.deliveryFeeCents,
    lateFeeCents: terms.lateFeeCents,
    vatCents: terms.vatCents,
    vatShares: vatSharesOf(terms.vatShares),
    // Le HT LIVRÉ : la règle du bon sur les montants du BL, jamais ceux de la commande (L6).
    pretaxCents: orderPretaxCents(terms),
    totalCents: terms.totalCents,
    discountAdjustment,
    ...(discountLabel === undefined ? {} : { discountLabel }),
    currency,
    settlement,
    ...pickupDiscountBaseOn(lines, billing.money.pickupDiscountBase),
    ...orderDiscountLinesOn(terms, billing.money.discountLines),
    ...discountLinesOf(parts),
    ...freeDeliveryOf(billing.money.freeDelivery),
    // Les TTC du BL lui-même — recomposés sur le livré (plan du centime, § 5).
    ...(terms.ttcTerms === null ? {} : ttcFieldsOf(terms.ttcTerms)),
  };
}

/** Les TTC du BL pour sa feuille : ses gestes, et la part de chaque taux quand elle est figée. */
function ttcFieldsOf(ttc: DeliveryNoteTtcTerms): Pick<SheetMoney, "ttcTerms" | "ttcByRate"> {
  const { byRate, ...gestures } = ttc;
  return { ttcTerms: gestures, ...(byRate === null ? {} : { ttcByRate: byRate }) };
}

/**
 * Le BL **de transport** : colisage, livreur, personne qui réceptionne.
 * Articles et quantités, une ligne par article, **aucun montant** — le type
 * n'a pas la propriété.
 */
export function carrierNoteOf(
  note: DeliveryNoteState,
  head: DeliveryNoteOrderHead,
  facts?: OrderCarrierFacts,
): CarrierNote {
  const delivery = carrierDeliveryOf(head.fulfillment, facts);
  return {
    ...commonOf(note, head),
    audience: "carrier",
    lines: carrierLinesOf(note.lines),
    ...(delivery === undefined ? {} : { delivery }),
  };
}

function pricedShapeOf(
  note: DeliveryNoteState,
  head: DeliveryNoteOrderHead,
  billing: DeliveryNoteOrderBilling,
) {
  return {
    ...commonOf(note, head),
    variant: billing.variant,
    customerPhone: billing.variant === "pro" ? null : billing.customerPhone,
    lines: note.lines.map(clientLineOf),
  };
}

/**
 * Le BL **client** : chiffré, pro (HT) ou public (TTC) comme le bon de commande.
 * `parts` : ses parts par remise, figées au départ (vide = la ligne d'hier).
 *
 * @throws {DeliveryNoteWithoutTermsError} le BL n'a pas encore son en-tête.
 */
export function clientNoteOf(
  note: DeliveryNoteState,
  head: DeliveryNoteOrderHead,
  billing: DeliveryNoteOrderBilling,
  parts: readonly NoteDiscountPartView[] = [],
): ClientNote {
  return {
    ...pricedShapeOf(note, head, billing),
    money: moneyOf(note, billing, parts),
    audience: "client",
  };
}

/**
 * Le BL **de l'équipe** : le client, plus l'état et ses dates. Sans en-tête
 * (BL d'avant E4a), ses montants sont `null` : l'équipe voit le BL, elle ne
 * lit pas de totaux qu'il ne porte pas.
 */
export function staffNoteOf(
  note: DeliveryNoteState,
  head: DeliveryNoteOrderHead,
  billing: DeliveryNoteOrderBilling,
  parts: readonly NoteDiscountPartView[] = [],
): StaffNote {
  return {
    ...pricedShapeOf(note, head, billing),
    money:
      note.terms === null
        ? null
        : moneyFrom({ terms: note.terms, lines: note.lines }, billing, parts),
    audience: "staff",
    status: note.status,
    plannedAt: note.plannedAt.toISOString(),
    preparedAt: note.preparedAt?.toISOString() ?? null,
    handedOverAt: note.handedOverAt?.toISOString() ?? null,
    voidedAt: note.voidedAt?.toISOString() ?? null,
    reprintNeeded: reprintNeededOf(note),
  };
}
