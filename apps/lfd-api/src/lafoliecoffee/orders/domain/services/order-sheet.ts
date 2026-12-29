import { customerReadsAmounts } from "@lfd/contracts";
import type {
  AtelierSheet,
  AtelierSheetLine,
  ClientSheet,
  ClientSheetLine,
  OrderLineView,
  OrderView,
  SheetCustomer,
  SheetFulfillment,
  SheetMoney,
  SheetVariant,
  StaffSheet,
  StaffSheetLine,
} from "@lfd/contracts";

import { unpricedClientLineOf, unpricedMoneyOf } from "./order-sheet-unpriced.js";
import { orderDiscountLinesOf } from "./order-sheet-discount-lines.js";
import { frozenPickupDiscountBaseOf } from "./pickup-discount-base.js";
import { preparedOfMarkedLines } from "./prepared-lines.js";

/**
 * **La projection d'une commande en bon de commande**, par audience.
 *
 * Pure et sans dépendance : ni horloge, ni aléa, ni port. Deux appels sur la
 * même commande rendent la **même** feuille, au champ près — c'est ce qui rendra
 * un tirage PDF idempotent sans verrou, et ce qui permet de l'éprouver sans
 * monter Nest.
 *
 * ## Pourquoi c'est ICI et pas dans le navigateur
 *
 * C'est une règle de sécurité avant d'être une règle d'écran. Si le SKU, le
 * tarif d'entrée et le nom des étages descendent dans la charge utile du client
 * et ne sont que masqués au rendu, ils sont **dans l'onglet réseau** — et un
 * client qui empile trois commandes reconstitue la grille tarifaire. Ce que le
 * serveur ne projette pas, l'écran ne peut pas fuiter.
 *
 * ## Ce que la feuille ne porte pas
 *
 * **Le jeton de remise.** Il est passé à part au seul gabarit qui l'affiche (le
 * courriel). S'il était ici, un rendu papier pourrait l'imprimer — et le papier
 * d'une livraison voyage dans le carton, où un coursier scannerait son propre
 * colis.
 *
 * Doc : `documentation/commandes/bon-et-pieces/architecture-bon-de-commande.md`.
 */

/**
 * **La révision d'une commande, telle que le bon la date** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.8 « Les autres blocs ») : `0` et
 * `revisedAt: null` à la passation, puis le numéro et l'instant de la dernière
 * modification. Lue par l'appelant à côté de la vue (`OwnedOrder.revision`) :
 * la vue de la commande ne la porte pas.
 */
export interface OrderRevisionStamp {
  readonly revision: number;
  /** ISO, ou `null` tant que la commande n'a pas été modifiée. */
  readonly revisedAt: string | null;
}

/**
 * La commande telle que passée. Le défaut des feuilles construites depuis une
 * seule vue (spécimens, tests) ; tout lecteur d'une vraie commande passe la
 * sienne.
 *
 * ⚠️ Cette constante remplace `REVISION_WITHOUT_AMENDMENTS`, qui valait `0`
 * sur toute commande, « le mécanisme d'avenant n'existe pas ». Le 2026-10-23,
 * le plan de modification a tranché : pas d'avenants, des RÉVISIONS — la clé
 * `r<n>` de l'archive désigne désormais une révision de la commande.
 */
export const AT_PLACEMENT: OrderRevisionStamp = { revision: 0, revisedAt: null };

/**
 * L'instant du tirage — celui où la **révision est devenue vraie**, pas celui
 * du rendu : la passation, ou la dernière modification.
 */
function issuedAtOf(order: OrderView, stamp: OrderRevisionStamp): string {
  return stamp.revisedAt ?? order.placedAt;
}

/**
 * L'adresse qui compte : celle de livraison en coursier, le point de retrait
 * sinon. `null` reste possible — une commande peut n'en avoir figé aucune.
 */
function fulfillmentOf(order: OrderView): SheetFulfillment {
  const agreed = order.fulfillment.contact.value;
  return {
    method: order.fulfillmentMethod,
    address: order.fulfillmentMethod === "delivery" ? order.deliveryAddress : order.pickupAddress,
    // Le nom du point est le libellé de son adresse figée : sans lui, le mail
    // et le bon ne disent que la ville.
    pickupLabel: pickupLabelOf(order),
    window: order.fulfillment.window.value,
    // Depuis une `OrderView`, la seule provenance possible est la commande : le
    // repli sur le détenteur du compte demande la société, que la vue ne porte
    // pas. Le lecteur de production, lui, sait le faire.
    contact:
      agreed === null
        ? null
        : {
            source: "order",
            name: `${agreed.prenom} ${agreed.nom}`.trim(),
            phone: agreed.telephone,
          },
    signatureRequired: order.fulfillment.signatureRequired.value,
  };
}

function pickupLabelOf(order: OrderView): string | null {
  if (order.fulfillmentMethod !== "pickup") return null;
  const label = order.pickupAddress?.label.trim() ?? "";
  return label === "" ? null : label;
}

/**
 * La commande qui fait SA facture. Un complément suit celle de son origine : le
 * papier ne la dirait pas « sa propre facture ». La vue tait déjà la marque d'un
 * payeur sur devis de période (`OrderSeparateInvoiceReadings`).
 */
function ownInvoiceOf(order: OrderView): Pick<SheetMoney, "separateInvoice"> {
  return order.separateInvoice?.orderNumber === order.orderNumber ? { separateInvoice: true } : {};
}

/** Les montants figés, recopiés — jamais recalculés. */
function moneyOf(order: OrderView): SheetMoney {
  return {
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    discountAdjustment: order.discountAdjustment,
    // Le libellé figé à la passation (L8b) ; absent, le papier nomme le point.
    ...(order.discountLabel === undefined ? {} : { discountLabel: order.discountLabel }),
    ...orderDiscountLinesOf(order),
    voucherDiscountCents: order.voucherDiscountCents,
    deliveryFeeCents: order.deliveryFeeCents,
    ...(order.freeDelivery === undefined ? {} : { freeDelivery: order.freeDelivery }),
    lateFeeCents: order.lateFeeCents,
    vatCents: order.vatCents,
    vatShares: order.vatShares,
    // Le HT commandé, calculé une fois par le lecteur (`orderPretaxCents`, L6).
    pretaxCents: order.pretaxCents,
    totalCents: order.totalCents,
    currency: order.currency,
    // Calculé UNE fois par le lecteur (`settlementRegimeOf`), et relu ici :
    // la fiche, la vue et les écrans disent le même régime (F5).
    settlement: order.settlement,
    ...ownInvoiceOf(order),
    // Recalculé depuis les lignes FIGÉES plutôt que recopié de la vue (lot C).
    ...frozenPickupDiscountBaseOf(order),
    ...(order.ttcTerms === undefined ? {} : { ttcTerms: order.ttcTerms }),
    ...(order.ttcByRate === undefined ? {} : { ttcByRate: order.ttcByRate }),
  };
}

/**
 * Les **libellés** des étages qui ont produit un effet, dans l'ordre.
 *
 * Seul le `label` sort : le contrat le déclare destiné au client, ce qui le rend
 * affichable des deux côtés. Le `stage`, le `ruleId` et la portée restent au
 * serveur — ce sont eux, la grille.
 *
 * Une ligne sans trace rend une liste vide, pas une phrase inventée.
 *
 * 🔴 **Seules les promotions se nomment** (décision de Hugo, 2026-11-02) : une
 * baisse venue d'une mercuriale, d'un palier ou d'un engagement ne porte
 * aucune mention — le libellé de ces règles est écrit par l'équipe pour
 * l'équipe, et le client n'en lit que le prix.
 */
function priceLabelsOf(line: OrderLineView): readonly string[] {
  return (line.pricing?.steps ?? [])
    .filter((step) => step.stage === "promotion")
    .map((step) => step.label);
}

/**
 * Le tarif d'**entrée**, seulement s'il diffère de ce qui a été facturé.
 *
 * `null` couvre deux cas qu'on ne peut pas distinguer et qui se rendent pareil :
 * aucune règle n'a joué, ou la ligne ne porte aucune trace. Le combler avec le
 * prix facturé affirmerait « aucune altération » sur les seules commandes qu'on
 * ne peut plus vérifier.
 *
 * ⚠️ Jumeau volontaire d'`entryPriceOf` dans `@lfd/b2b-ui` : ce paquet est
 * Angular, le serveur ne peut pas l'importer. Les deux dérivations doivent dire
 * la même chose — si l'une bouge, l'autre aussi.
 */
function entryPriceOf(line: OrderLineView): number | null {
  const base = line.pricing?.basePriceMillicents ?? null;
  return base === null || base === line.unitPriceMillicents ? null : base;
}

function atelierLineOf(line: OrderLineView): AtelierSheetLine {
  return {
    sku: line.sku,
    productName: line.productName,
    quantity: line.quantity,
    ...weightMarkOf(line),
  };
}

/**
 * La marque d'une ligne au poids, et RIEN pour une ligne à la pièce : une
 * feuille à la pièce se rend au bit près comme avant la vente au poids
 * (`vente-au-poids.md`, P3).
 */
function weightMarkOf(line: Pick<OrderLineView, "saleUnit">): { readonly saleUnit?: "weight" } {
  return line.saleUnit === "weight" ? { saleUnit: "weight" } : {};
}

function clientLineOf(line: OrderLineView): ClientSheetLine {
  return {
    sku: line.sku,
    productName: line.productName,
    quantity: line.quantity,
    ...weightMarkOf(line),
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    lineTotalCents: line.lineTotalCents,
    unitPriceTtcCents: line.unitPriceTtcCents,
    lineTotalTtcCents: line.lineTotalTtcCents,
    priceLabels: priceLabelsOf(line),
    ...(line.pickupDiscountEligible === false ? { pickupDiscountEligible: false as const } : {}),
  };
}

function staffLineOf(line: OrderLineView): StaffSheetLine {
  return {
    ...clientLineOf(line),
    sku: line.sku,
    entryPriceMillicents: entryPriceOf(line),
    floored: line.pricing?.floored ?? false,
  };
}

/**
 * **Le document parle-t-il taxe comprise ?**
 *
 * 🔴 **Une seule définition**, lue par le rendu PDF et par lui seul aujourd'hui.
 * L'écrire deux fois — une par surface — donnerait un jour un document qui
 * titre « PU HT » au-dessus de montants TTC, et c'est le défaut de cette pièce
 * que personne ne remarque avant un client.
 *
 * La question n'est pas « qui commande » mais **« ai-je un TTC scellé à
 * montrer »** : l'audience a été tranchée à la passation, une fois, par le seul
 * endroit qui la connaisse. Un `null` couvre indifféremment une commande
 * professionnelle et une commande antérieure à R3 — les deux se rendent en hors
 * taxe, c'est-à-dire exactement comme avant R3.
 *
 * ⚠️ **`lines.length > 0` n'est pas une précaution de style** : `every` est vrai
 * sur une liste vide, et une feuille sans ligne basculerait donc en TTC sans
 * avoir un seul montant à montrer. La passation l'interdit — mais une lecture
 * ne se repose pas sur l'invariant d'une écriture.
 *
 * ⚠️ **`renderOrderSheetText` de `@lfd/b2b-ui` n'en a PAS besoin**, et c'est une
 * propriété de la décision A, pas un oubli (vérifié le 2026-09-21) : le hors
 * taxe n'est jamais réécrit, donc ce bon texte continue d'imprimer du hors taxe
 * sous des intitulés hors taxe. Dériver au rendu l'aurait piégé le jour où son
 * drapeau remonte.
 */
export function sheetShowsTtc(sheet: {
  readonly lines: readonly Pick<ClientSheetLine, "unitPriceTtcCents" | "lineTotalTtcCents">[];
}): boolean {
  return (
    sheet.lines.length > 0 &&
    sheet.lines.every((line) => line.unitPriceTtcCents !== null && line.lineTotalTtcCents !== null)
  );
}

/** La note de l'adresse figée sur la commande, absente quand elle ne dit rien. */
function addressNoteOf(order: OrderView): { readonly addressNote?: string } {
  const addressNote = order.fulfillment.addressNote ?? "";
  return addressNote === "" ? {} : { addressNote };
}

/** Ce que toute feuille porte, quelle que soit son audience. */
function commonOf(order: OrderView, stamp: OrderRevisionStamp) {
  return {
    orderId: order.id,
    reference: order.orderNumber,
    placedAt: order.placedAt,
    requestedFor: order.requestedDeliveryDate,
    fulfillment: fulfillmentOf(order),
    note: order.note,
    // Écrite seulement quand l'adresse en a une : une feuille sans consignes
    // se rend au bit près comme une feuille d'avant leur recopie.
    ...addressNoteOf(order),
    origin: order.origin,
    issuedAt: issuedAtOf(order, stamp),
    revision: stamp.revision,
    externalOrderNumber: order.externalOrderNumber ?? null,
  };
}

/**
 * La feuille du fournil : ce qu'on fabrique, par quel SKU on le retrouve, et
 * **aucun montant**. Pas masqué — absent : le type n'a pas la propriété.
 *
 * Une feuille oubliée sur un plan de travail ne doit pas raconter les prix
 * négociés à qui la ramasse, et celle d'une livraison voyage dans le carton.
 */
export function atelierSheetOf(
  order: OrderView,
  customer: SheetCustomer,
  stamp: OrderRevisionStamp = AT_PLACEMENT,
): AtelierSheet {
  return {
    ...commonOf(order, stamp),
    audience: "atelier",
    customer,
    // Le préparé : l'atelier compte un article, payé ou offert.
    lines: preparedOfMarkedLines(order.lines).map(atelierLineOf),
  };
}

/**
 * Le client, tel que la seule commande le connaît : `customerLabel`, la
 * personne (le public) ou la raison sociale. Repli de la feuille du client
 * quand l'appelant ne lui passe pas le client de la société (`billedCustomer`,
 * qui porte l'enseigne) ; les deux champs portent la même valeur plutôt
 * qu'un nom commercial inventé, et le document n'imprime qu'une ligne.
 */
function clientCustomerOf(order: OrderView): SheetCustomer {
  return { tradeName: order.customerLabel, legalName: order.customerLabel };
}

/**
 * Le bon pro, ou le bon public — **lu sur la commande**, jamais deviné au rendu.
 *
 * Public = sans société, y compris la commande personnelle d'un pro : c'est un
 * achat de particulier, réglé à la commande (plan `architecture-bon-de-commande.md`, §5).
 */
function variantOf(order: OrderView): SheetVariant {
  return order.companyId === null ? "public" : "pro";
}

/**
 * Le téléphone que le bon public imprime : celui de l'acheteur, s'il en a un.
 * Une chaîne vide n'est pas un numéro — la ligne disparaît plutôt que de
 * s'imprimer vide.
 */
function customerPhoneOf(variant: SheetVariant, buyerPhone: string | null): string | null {
  if (variant === "pro" || buyerPhone === null) {
    return null;
  }
  const trimmed = buyerPhone.trim();
  return trimmed === "" ? null : trimmed;
}

/** Les lignes et les montants du client, tus au serveur quand il ne doit pas les lire. */
function clientAmountsOf(order: OrderView): Pick<ClientSheet, "lines" | "money"> {
  const lines = order.lines.map(clientLineOf);
  const money = moneyOf(order);
  return customerReadsAmounts(order.settlement)
    ? { lines, money }
    : { lines: lines.map(unpricedClientLineOf), money: unpricedMoneyOf(money) };
}

/**
 * La feuille du client : son engagement, dans ses mots.
 *
 * `billedCustomer` : le client de la société, lu par l'appelant — l'enseigne
 * en tête et la raison sociale en mention légale, celle du PAYEUR copiée à la
 * passation quand un autre a réglé (`sous-comptes.md` §2.3, §3). `null` sans
 * société : la feuille se replie sur `customerLabel`.
 *
 * `buyerPhone` : le téléphone de l'acheteur (`placedByUserId`), lu par
 * l'appelant au moment de construire la feuille. Seul le bon public l'imprime.
 */
export function clientSheetOf(
  order: OrderView,
  billedCustomer: SheetCustomer | null = null,
  buyerPhone: string | null = null,
  stamp: OrderRevisionStamp = AT_PLACEMENT,
): ClientSheet {
  const variant = variantOf(order);
  return {
    ...commonOf(order, stamp),
    audience: "client",
    customer: billedCustomer ?? clientCustomerOf(order),
    variant,
    customerPhone: customerPhoneOf(variant, buyerPhone),
    ...clientAmountsOf(order),
  };
}

/**
 * La même, **augmentée**. C'est toute la promesse d'une pièce unique : quand le
 * client appelle en lisant sa feuille, le commercial lit la sienne et les deux
 * tombent juste — le vocabulaire diffère, jamais les montants.
 */
export function staffSheetOf(
  order: OrderView,
  customer: SheetCustomer,
  stamp: OrderRevisionStamp = AT_PLACEMENT,
): StaffSheet {
  return {
    ...commonOf(order, stamp),
    audience: "staff",
    customer,
    lines: order.lines.map(staffLineOf),
    money: moneyOf(order),
  };
}

/**
 * ⚠️ **Il n'y a volontairement PAS de `orderSheetOf(order, audience)`.**
 *
 * Un tel aiguilleur existait, et il était un passif : c'est exactement l'appel
 * qu'on ajoute « pour factoriser » le jour où une route reçoit une audience en
 * paramètre — et ce jour-là, le demandeur choisit ce qu'il lit. Trois fonctions
 * nommées, chacune avec les entrées que son audience exige, ne se détournent
 * pas de la même façon : la feuille du client ne prend pas de `customer` parce
 * qu'elle n'en a pas, et celles du fournil et du bureau ne peuvent pas s'en
 * passer.
 */
