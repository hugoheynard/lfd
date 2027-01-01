import type { CollectableOrder } from "../ports/collection-candidates.reader.js";
import type { CollectableManualInvoice } from "../ports/manual-collection-candidates.reader.js";
import type { CollectionMandate } from "../ports/collection-mandates.reader.js";
import type { BillingFollow } from "../ports/statement-billing.reader.js";
import type { CollectionFormName } from "../value-objects/collection-form.js";
import type { CollectionMeans } from "../value-objects/collection-means.js";
import type { SepaScheme } from "../value-objects/sepa-scheme.js";
import { billedPayerOf } from "./billed-payer.js";
import {
  judgeMandate,
  leavesInvoiceAlone,
  type JudgedOrder,
  type Verdict,
  type VerdictContext,
} from "./collection-verdict.js";
import { debitsByScheme, nameOf } from "./collection-debit-drafts.js";
import { frozenOf } from "./collectable-order-frozen.js";
import { isBillable } from "./invoice-billability.js";
import type { Invoice } from "./invoice-dossier.types.js";
import type { CollectionExclusionReason } from "../entities/order-collection.js";

/**
 * **Qui paie quoi, sous quel mandat, chez quelle entité** — la partie pure de
 * la constitution d'un lot (plan `lot-de-prelevement-fige.md`).
 *
 * Pour chaque commande, dans cet ordre :
 *
 * 1. **le payeur** se résout par `billedPayerOf` — le principal que le site
 *    suivait en `billing` à la date de la commande, sinon la société ;
 * 2. si ce payeur n'est plus suivi **aujourd'hui** → `payer_detached` : le
 *    principal n'est jamais débité d'office pour un sous-compte qui ne le suit
 *    plus (Hugo, 2026-10-05, sous-comptes §2.1 quater) ;
 * 3. **le mandat effectif** (sous-comptes §2.1 ter) : pour un site réglé
 *    par son principal dont la forme, à la clôture, est « mandat du site »
 *    (sur le RIB du principal ou le sien), le mandat actif du SITE qui nomme
 *    ce principal débiteur ; à défaut, ou dans la forme « mandat du
 *    principal », le mandat actif du payeur. Aucun → `no_mandate` ; deux
 *    créanciers → `ambiguous_creditor` (une interdiction, pas un tirage).
 *    Les lignes se groupent PAR MANDAT : une par site dans les formes 2 et 3 ;
 * 4. un mandat d'une AUTRE entité laisse la commande intacte : elle appartient
 *    au lot de cette entité-là ;
 * 5. un mandat ponctuel déjà prélevé → `one_off_consumed` ;
 * 6. un schéma dont le lot de cette clôture vit déjà laisse la commande
 *    intacte : elle attend le lot suivant (la course avec la passation, §3) ;
 * 7. un bon qu'on ne sait pas facturer → `unbillable` : écarté, nommé, il ne
 *    bloque pas les autres (plan `le-prelevement-suit-la-facture.md`).
 *    Jugé en dernier : un bon d'une autre entité n'est pas le nôtre à écarter.
 *
 * Les étapes 1 à 6 vivent dans `collection-verdict.ts` (`judgeMandate`).
 *
 * ## Deux sortes de lignes depuis E4
 *
 * - **Une ligne qui encaisse des FACTURES ÉMISES** (plan
 *   `facture-emise.md`) : un bon couvert par une facture
 *   se juge AVEC elle — la facture entière, ou rien. Ses bons tous au même
 *   mandat → elle entre ; un bon ailleurs → elle attend ; un bon écarté →
 *   tous ses bons le sont, pour la même raison ; plusieurs mandats →
 *   `invoice_split` (depuis E4b, seulement si les mandats ont changé après
 *   l'émission : la facture du mois se fait par mandat). Montant = Σ TTC des factures, rien n'est recalculé.
 * - **Une ligne d'ARRÊTÉ**, l'ancien chemin, pour les seuls bons passés
 *   avant la mise en service de la facture du mois (`invoicingFloor`) : ils
 *   n'auront jamais de facture du mois. Montant = **total TTC de la facture
 *   calculée** en une fois sur ses bons (`simulateInvoiceDossier`), pas leur
 *   somme ; l'arrêté la fige.
 *
 * ## Le moyen d'encaissement (`le-paiement-par-virement.md`)
 *
 * - Un bon facturé suit le moyen que SA FACTURE a figé (K2) : une facture au
 *   virement n'est jamais prélevée, ses bons restent intacts — ni écartés,
 *   ni comptés « sans mandat » ; une facture au prélèvement (ou sans moyen,
 *   d'avant le chantier) l'est, même si le payeur est passé au virement depuis.
 * - Un bon sans facture (l'arrêté) suit le moyen de la période de son solde
 *   (K9) : au virement, pas d'arrêté (V10), le bon reste intact.
 *
 * Un bon passé APRÈS la mise en service et sans facture n'entre pas : il
 * attend la sienne (la facture du mois l'a signalé, ou ne l'a pas encore
 * vu). Il n'est ni arrêté — il serait alors facturé deux fois —, ni écarté.
 * Sans plancher (`null`), seuls les bons facturés prennent le nouveau
 * chemin : l'absence du plancher ne peut jamais faire arrêter un bon facturé.
 *
 * La somme des bons est gardée à côté (`ordersTotalCents`) ; l'écart
 * appartient à la ligne, jamais à un bon.
 *
 * ⚠️ Un mandat actif SANS créancier (`creditor_id` nul, RUM reprise) ne
 * rattache à aucune entité : il compte comme absent. Choix conservateur — il
 * rend le lot indéposable et nomme la société — écrit au rapport du lot P1
 * plutôt que tranché en silence.
 */

export interface AssemblyInput {
  readonly legalEntityId: string;
  /** L'instant de la constitution — celui auquel on juge le détachement. */
  readonly at: Date;
  /**
   * Début de la période DU PAYEUR que le lot encaisse : une commande d'avant
   * est « reprise » (`RmtInf`). Pas le début du lot — le lot d'un lundi peut
   * encaisser le mois d'un payeur mensuel (M3, plan
   * `plan-rythme-de-facturation.md` §15.8-6).
   */
  readonly payerPeriodStartsAt: (payerCompanyId: string) => Date;
  readonly orders: readonly CollectableOrder[];
  /** Les factures libres que ce lot prend, déjà triées sur la clôture de leur payeur. */
  readonly manualInvoices: readonly CollectableManualInvoice[];
  readonly follows: readonly BillingFollow[];
  readonly mandates: readonly CollectionMandate[];
  /** La forme de prélèvement des sites à la clôture ; absent = `principal_mandate`. */
  readonly collectionForms: ReadonlyMap<string, CollectionFormName>;
  readonly consumedMandates: ReadonlySet<string>;
  readonly companyNames: ReadonlyMap<string, string>;
  /** Les payeurs qui sont nos restaurants maintenant : aucun de leurs bons ne se prélève. */
  readonly inHousePayers: ReadonlySet<string>;
  readonly liveSchemes: readonly SepaScheme[];
  /** Les factures émises (380) qui couvrent ces bons, par bon (E4). */
  readonly invoices: ReadonlyMap<string, CollectableInvoice>;
  /**
   * La mise en service de la facture du mois : un bon passé depuis, sans
   * facture, attend la sienne. `null` = tous les bons sans facture suivent
   * l'ancien chemin (l'aperçu, qui simule ; une base sans plancher).
   */
  readonly invoicingFloor: Date | null;
  /**
   * Le moyen de la période où un bon SANS facture a été soldé (K9) — lu au
   * début de cette période du payeur. `settledOn` : `AAAA-MM-JJ`, Paris.
   */
  readonly statementMeansOf: (payerId: string, settledOn: string) => CollectionMeans;
  /**
   * Le moyen que la fiche du payeur porte aujourd'hui, programmé compris.
   * Il ne joue que pour un bon que le moyen figé laisserait **sans mandat** :
   * un payeur passé au virement depuis n'est alors plus reporté de lot en lot,
   * ses bons quittent le prélèvement et se suivent en virement (Hugo,
   * 2026-12-01). Un bon prélevable reste prélevé (K2) : la facture fait foi,
   * et l'avis de prélèvement est parti. Absent : le moyen figé seul.
   */
  readonly currentMeansOf?: (payerId: string) => CollectionMeans;
}

/**
 * Le verdict sur le moyen figé, sauf un bon sans mandat d'un payeur passé
 * au virement depuis : celui-là sort du prélèvement comme un virement.
 *
 * Un payeur **maison** n'est jamais prélevé, quelle que soit la date de la
 * commande (Hugo, 2026-12-15) : son bon est écarté et nommé, au lieu de
 * disparaître — « Réglée autrement » l'en sort. Jugé ici parce que le payeur
 * d'un vieux bon se résout par son suivi à date, que SQL ne connaît pas.
 */
function judged(order: JudgedOrder, context: VerdictContext, input: AssemblyInput): Verdict {
  const verdict = judgeMandate(order, context);
  const payerId = billedPayerOf(order, input.follows);
  if (
    input.inHousePayers.has(payerId) &&
    (verdict.kind === "debit" || verdict.kind === "exclude")
  ) {
    return { kind: "exclude", reason: "in_house_payer", payerId };
  }
  if (verdict.kind !== "exclude" || verdict.reason !== "no_mandate") {
    return verdict;
  }
  return selfPaidVerdictOf(input.currentMeansOf?.(payerId), verdict);
}

/**
 * Un bon sans mandat d'un payeur passé depuis à un moyen que rien ne prélève
 * sort du lot sous ce moyen ; au prélèvement (ou sans fiche), il reste exclu.
 */
function selfPaidVerdictOf(
  current: CollectionMeans | undefined,
  verdict: Verdict & { readonly kind: "exclude" },
): Verdict {
  switch (current) {
    case "bank_transfer":
      return { kind: "bank_transfer", payerId: verdict.payerId };
    case "card_link":
      return { kind: "card", payerId: verdict.payerId };
    case "sepa_debit":
    case undefined:
      return verdict;
    default: {
      const unknown: never = current;
      return unknown;
    }
  }
}

/** Une facture émise que le lot peut encaisser — sa pièce est figée ailleurs. */
export interface CollectableInvoice {
  readonly invoiceId: string;
  readonly number: string;
  /** Son total TTC — ce que la ligne prélève pour elle. */
  readonly totalCents: number;
  /** TOUS ses bons : elle ne se prélève qu'entière. Vide pour une facture libre, et pour elle seule. */
  readonly orderIds: readonly string[];
  /**
   * Ses bons À PRÉLEVER : tous, sauf ceux qui n'ont rien à régler
   * (`nothing_due`). Une facture mixte (50 € + 0 €) se prélève pour son
   * total quand ses bons à prélever sont tous là.
   */
  readonly collectableOrderIds: readonly string[];
  /**
   * Le moyen qu'elle a figé (K2, K10) : `nothing_due` pour une facture
   * rien à payer ; `bank_transfer` pour le code 58 ; `card` pour le code
   * 48 ; `sepa_debit` sinon —
   * prélèvement sous mandat, ou aucun moyen écrit (sans mandat, ou d'avant
   * le chantier), qui se lit « prélèvement ».
   */
  readonly means: InvoiceCollectionMeans;
}

/**
 * Le moyen d'une facture émise : celui d'un payeur, la carte (code 48), ou
 * « rien à payer » — une facture à total nul (plan des commandes à zéro,
 * § 2.4). Ni la carte ni « rien à payer » ne se prélèvent.
 */
export type InvoiceCollectionMeans = "sepa_debit" | "bank_transfer" | "card" | "nothing_due";

/**
 * Ce que la ligne encaisse : l'arrêté d'une facture calculée (bons d'avant la
 * facture du mois), ou des factures émises (E4).
 */
export type DebitSettlement =
  | {
      readonly kind: "statement";
      /** Calculée une fois ; l'arrêté (F3) la fige telle quelle. */
      readonly invoice: Invoice;
    }
  | { readonly kind: "invoices"; readonly invoices: readonly CollectableInvoice[] };

/** Une ligne à venir : un payeur, son mandat, ses commandes. */
export interface DebitDraft {
  readonly payerId: string;
  readonly debtorName: string;
  readonly mandate: CollectionMandate;
  readonly orders: readonly CollectableOrder[];
  readonly settles: DebitSettlement;
  /** Ce que la ligne prélève : le TTC de l'arrêté, ou Σ TTC des factures. */
  readonly amountCents: number;
  /** Σ des totaux des bons — l'écart est `amountCents − ordersTotalCents`. */
  readonly ordersTotalCents: number;
  readonly priorOrderCount: number;
  /** Ses factures libres : sans bon, elles sortent de l'écart. */
  readonly manualInvoices: ManualInvoicesShare;
}

/** La part d'une ligne faite de factures libres. */
export interface ManualInvoicesShare {
  readonly count: number;
  readonly totalCents: number;
}

export interface Exclusion {
  readonly order: CollectableOrder;
  readonly reason: CollectionExclusionReason;
}

/** Une facture libre écartée : elle se représente au lot suivant. */
export interface ManualExclusion {
  readonly invoice: CollectableManualInvoice;
  readonly reason: CollectionExclusionReason;
}

export interface Assembly {
  /** Par schéma, dans l'ordre des rangs (RCUR d'abord, puis par nom). */
  readonly debits: ReadonlyMap<SepaScheme, readonly DebitDraft[]>;
  readonly exclusions: readonly Exclusion[];
  readonly manualExclusions: readonly ManualExclusion[];
  /** Les payeurs sans mandat, par leur nom — ils rendent le lot indéposable (Q2). */
  readonly unmandatedCompanies: readonly string[];
}

/** Un mandat, ses bons, et ses factures (`null` : une ligne d'arrêté). */
export interface DebitGroup {
  readonly payerId: string;
  readonly mandate: CollectionMandate;
  readonly orders: CollectableOrder[];
  /** `null` : une ligne d'arrêté. */
  readonly invoices: CollectableInvoice[] | null;
}

/** Ce que l'assemblage accumule. */
interface Accumulator {
  readonly exclusions: Exclusion[];
  readonly manualExclusions: ManualExclusion[];
  readonly unmandated: Set<string>;
  readonly groups: Map<string, DebitGroup>;
}

export function assembleCollection(input: AssemblyInput): Assembly {
  const acc: Accumulator = {
    exclusions: [],
    manualExclusions: [],
    unmandated: new Set(),
    groups: new Map(),
  };
  const invoiced = new Map<string, { invoice: CollectableInvoice; orders: CollectableOrder[] }>();
  for (const order of input.orders) {
    const invoice = input.invoices.get(order.orderId);
    if (invoice !== undefined) {
      const entry = invoiced.get(invoice.invoiceId) ?? { invoice, orders: [] };
      entry.orders.push(order);
      invoiced.set(invoice.invoiceId, entry);
    } else if (input.invoicingFloor === null || order.placedAt < input.invoicingFloor) {
      collectStatementOrder(order, input, acc);
    }
  }
  for (const { invoice, orders } of invoiced.values()) {
    collectInvoice(invoice, orders, input, acc);
  }
  for (const invoice of input.manualInvoices) {
    collectManualInvoice(invoice, input, acc);
  }
  return {
    debits: debitsByScheme([...acc.groups.values()], input),
    exclusions: acc.exclusions,
    manualExclusions: acc.manualExclusions,
    unmandatedCompanies: [...acc.unmandated].sort((left, right) => left.localeCompare(right, "fr")),
  };
}

/** L'ancien chemin : un bon jugé seul, facturable ou écarté. */
function collectStatementOrder(order: CollectableOrder, input: AssemblyInput, acc: Accumulator) {
  const verdict = judged(
    order,
    { ...input, collectionMeansOf: (payerId) => input.statementMeansOf(payerId, order.settledOn) },
    input,
  );
  if (verdict.kind === "debit" && !isBillable(frozenOf(order))) {
    acc.exclusions.push({ order, reason: "unbillable" });
    return;
  }
  if (verdict.kind === "exclude") {
    exclude([order], verdict, input, acc);
    return;
  }
  if (verdict.kind === "debit") {
    groupOf(acc, `${verdict.mandate.mandateId}#statement`, verdict, null).orders.push(order);
  }
}

/**
 * Une facture se juge entière : ses bons ouverts doivent être TOUS là (un bon
 * déjà réglé autrement la laisse en attente — elle ne se prélève pas en
 * morceaux), puis tous au même mandat.
 */
function collectInvoice(
  invoice: CollectableInvoice,
  orders: readonly CollectableOrder[],
  input: AssemblyInput,
  acc: Accumulator,
): void {
  const means = invoice.means;
  // Rien à payer : la facture ne se prélève pas, ses bons non plus.
  if (orders.length !== invoice.collectableOrderIds.length || means === "nothing_due") {
    return;
  }
  const context = { ...input, collectionMeansOf: () => means };
  const verdicts = orders.map((order) => judged(order, context, input));
  if (verdicts.some(leavesInvoiceAlone)) {
    return;
  }
  const excluded = verdicts.find((verdict) => verdict.kind === "exclude");
  if (excluded !== undefined) {
    exclude(orders, excluded, input, acc);
    return;
  }
  const debits = verdicts.flatMap((verdict) => (verdict.kind === "debit" ? [verdict] : []));
  const [first] = debits;
  if (first === undefined) {
    return;
  }
  // Depuis E4b (2026-10-08), la facture du mois se fait PAR MANDAT effectif :
  // elle n'émet plus de facture à cheval, et ce motif n'est plus le cas
  // normal. Il reste le seul filet quand les mandats ont CHANGÉ entre
  // l'émission et le lot (mandat révoqué, forme de prélèvement du site
  // changée) — à trancher, rapport du lot E4b. La valeur reste en base.
  if (new Set(debits.map((debit) => debit.mandate.mandateId)).size > 1) {
    acc.exclusions.push(...orders.map((order) => ({ order, reason: "invoice_split" as const })));
    return;
  }
  const group = groupOf(acc, `${first.mandate.mandateId}#invoices`, first, []);
  group.orders.push(...orders);
  group.invoices?.push(invoice);
}

/**
 * **Une facture libre**, jugée comme la facture du mois que son client
 * recevrait aujourd'hui : son mandat d'AUJOURD'HUI (la référence imprimée est
 * une mention), et nos restaurants. Elle rejoint
 * la ligne des factures du même mandat : deux factures, un seul débit.
 *
 * Seuls comptent les mandats de la société qui FACTURE. Un bon dont le mandat
 * est ailleurs part avec le lot de l'autre société ; une facture libre n'a pas
 * d'autre lot : sans mandat ici, elle est écartée et son client nommé, au lieu
 * d'attendre sans que personne le sache. De même pour un client passé au
 * virement ou à la carte : un bon quitterait le lot en silence, elle reste
 * écartée, visible, et se règle par virement ou « autrement ».
 */
function collectManualInvoice(
  invoice: CollectableManualInvoice,
  input: AssemblyInput,
  acc: Accumulator,
): void {
  const { payerId } = invoice;
  const { currentMeansOf: _ordersOnly, ...withoutCurrentMeans } = input;
  const ownMandates = input.mandates.filter(
    (mandate) => mandate.creditorId === input.legalEntityId,
  );
  const verdict = judged(
    { companyId: payerId, placedAt: input.at, billedCompanyId: payerId },
    { ...input, mandates: ownMandates, collectionMeansOf: () => "sepa_debit" },
    withoutCurrentMeans,
  );
  if (verdict.kind === "exclude") {
    acc.manualExclusions.push({ invoice, reason: verdict.reason });
    if (verdict.reason === "no_mandate") {
      acc.unmandated.add(nameOf(verdict.payerId, input.companyNames));
    }
    return;
  }
  if (verdict.kind === "debit") {
    groupOf(acc, `${verdict.mandate.mandateId}#invoices`, verdict, []).invoices?.push({
      invoiceId: invoice.invoiceId,
      number: invoice.number,
      totalCents: invoice.amountCents,
      orderIds: [],
      collectableOrderIds: [],
      means: "sepa_debit",
    });
  }
}

function exclude(
  orders: readonly CollectableOrder[],
  verdict: Extract<Verdict, { kind: "exclude" }>,
  input: AssemblyInput,
  acc: Accumulator,
): void {
  acc.exclusions.push(...orders.map((order) => ({ order, reason: verdict.reason })));
  if (verdict.reason === "no_mandate") {
    acc.unmandated.add(nameOf(verdict.payerId, input.companyNames));
  }
}

function groupOf(
  acc: Accumulator,
  key: string,
  verdict: Extract<Verdict, { kind: "debit" }>,
  invoices: CollectableInvoice[] | null,
): DebitGroup {
  const existing = acc.groups.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const group: DebitGroup = {
    payerId: verdict.payerId,
    mandate: verdict.mandate,
    orders: [],
    invoices,
  };
  acc.groups.set(key, group);
  return group;
}
