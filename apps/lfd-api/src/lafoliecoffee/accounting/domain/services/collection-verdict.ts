import type { CollectionExclusionReason } from "../entities/order-collection.js";
import type { CollectionMandate } from "../ports/collection-mandates.reader.js";
import type { BillingFollow } from "../ports/statement-billing.reader.js";
import {
  collectsOnSiteMandate,
  DEFAULT_COLLECTION_FORM,
  type CollectionFormName,
} from "../value-objects/collection-form.js";
import type { CollectionMeans } from "../value-objects/collection-means.js";
import type { SepaScheme } from "../value-objects/sepa-scheme.js";
import { billedPayerOf, billingFollowAt } from "./billed-payer.js";

/**
 * **Sous quel mandat un bon se prélève** — les étapes 1 à 6 de
 * `assembleCollection`, sorties pour que la facture du mois (E4) fige le
 * MÊME mandat que le lot prendra (BG-16), et que le lot juge une facture
 * bon par bon sans recopier la règle.
 *
 * Le jugement « facturable ? » (étape 7) n'est pas ici : il ne regarde que
 * les bons sans facture émise — une facture émise l'a déjà été.
 */

/** Ce qu'il faut savoir d'un bon pour le juger. */
export interface JudgedOrder {
  readonly companyId: string;
  readonly placedAt: Date;
  readonly billedCompanyId: string | null;
}

/** Le monde dans lequel on juge : les mêmes lectures que la constitution. */
export interface VerdictContext {
  readonly legalEntityId: string;
  /** L'instant auquel on juge le détachement. */
  readonly at: Date;
  readonly follows: readonly BillingFollow[];
  readonly mandates: readonly CollectionMandate[];
  /** La forme de prélèvement des sites ; absent = `principal_mandate`. */
  readonly collectionForms: ReadonlyMap<string, CollectionFormName>;
  readonly consumedMandates: ReadonlySet<string>;
  readonly liveSchemes: readonly SepaScheme[];
  /**
   * **Le moyen d'encaissement** du payeur pour ce qu'on juge (plan
   * `le-paiement-par-virement.md`, K3) : celui de la période
   * facturée pour la facture du mois et le compte des clients, celui que la
   * FACTURE a figé pour un bon facturé (K2), celui de la période de son
   * solde pour un bon sans facture (K9). Un seul endroit où le lire.
   */
  readonly collectionMeansOf: (payerId: string) => JudgedMeans;
}

/**
 * Le moyen sous lequel on juge un bon : celui d'un payeur (la carte par lien
 * comprise), ou la carte (code 48) qu'une FACTURE a figée. Ni l'une ni
 * l'autre n'est jamais prélevée.
 */
export type JudgedMeans = CollectionMeans | "card";

export type Verdict =
  | { readonly kind: "debit"; readonly payerId: string; readonly mandate: CollectionMandate }
  | {
      readonly kind: "exclude";
      readonly reason: CollectionExclusionReason;
      readonly payerId: string;
    }
  | { readonly kind: "elsewhere" }
  /**
   * Le payeur règle ce bon par virement (K3) : il n'est ni prélevé ni
   * écarté — et jamais compté « sans mandat ». Rien ne s'écrit sur lui.
   */
  | { readonly kind: "bank_transfer"; readonly payerId: string }
  /**
   * La facture du bon se paie par carte (code 48), ou son payeur règle par
   * carte sur le lien de chaque facture : comme un virement, il
   * n'est ni prélevé ni écarté, jamais compté « sans mandat », et rien ne
   * s'écrit sur lui. Une forme à part : celle du virement est servie.
   */
  | { readonly kind: "card"; readonly payerId: string };

/**
 * Le verdict d'un bon, sans le jugement « facturable » : moyen d'encaissement
 * (un virement ou une carte s'arrête là), payeur détaché, mandat effectif, créancier,
 * mandat ponctuel consommé, schéma déjà pris.
 */
export function judgeMandate(order: JudgedOrder, context: VerdictContext): Verdict {
  const payerId = billedPayerOf(order, context.follows);
  const means = context.collectionMeansOf(payerId);
  switch (means) {
    case "bank_transfer":
      return { kind: "bank_transfer", payerId };
    case "card":
    case "card_link":
      return { kind: "card", payerId };
    case "sepa_debit":
      return judgeDebit(order, payerId, context);
    default: {
      const unknown: never = means;
      return unknown;
    }
  }
}

/**
 * Un bon qui laisse sa facture hors du lot, sans l'écarter : prélevé ailleurs,
 * ou facture au virement ou à la carte — rien ne s'écrit sur elle.
 */
export function leavesInvoiceAlone(verdict: Verdict): boolean {
  switch (verdict.kind) {
    case "elsewhere":
    case "bank_transfer":
    case "card":
      return true;
    case "debit":
    case "exclude":
      return false;
    default: {
      const unknown: never = verdict;
      return unknown;
    }
  }
}

/** Le jugement d'un bon au prélèvement : détachement, mandat, créancier, schéma. */
function judgeDebit(order: JudgedOrder, payerId: string, context: VerdictContext): Verdict {
  if (payerId !== order.companyId) {
    const now = billingFollowAt(order.companyId, context.at, context.follows);
    if (now?.payerId !== payerId) {
      return { kind: "exclude", reason: "payer_detached", payerId };
    }
  }
  const { candidates, answerable } = effectiveMandates(order, payerId, context);
  const creditors = new Set(candidates.map((mandate) => mandate.creditorId));
  const mandate = candidates[0];
  if (mandate === undefined) {
    // `payerId` porte ici qui NOMMER : le site quand il a choisi son mandat.
    return { kind: "exclude", reason: "no_mandate", payerId: answerable };
  }
  if (creditors.size > 1) {
    return { kind: "exclude", reason: "ambiguous_creditor", payerId };
  }
  if (mandate.creditorId !== context.legalEntityId) {
    return { kind: "elsewhere" };
  }
  if (mandate.paymentType === "one_off" && context.consumedMandates.has(mandate.mandateId)) {
    return { kind: "exclude", reason: "one_off_consumed", payerId };
  }
  if (context.liveSchemes.includes(mandate.scheme)) {
    return { kind: "elsewhere" };
  }
  return { kind: "debit", payerId, mandate };
}

/**
 * **Ce payeur est-il débité chez cette entité à `at` ?** — le jugement EXACT
 * du lot (`judgeMandate`), rejoué sur un bon que le payeur passerait lui-même
 * à cet instant, facturé en son nom. Le compte des clients le lit (2026-10-23)
 * pour ne pas fabriquer lui-même ce bon.
 *
 * `liveSchemes` est vide : un schéma déjà pris par un lot vivant renvoie un
 * bon au lot suivant, il ne fait pas d'un payeur un non-débité. Un payeur au
 * virement à `at` n'est pas débité (K3).
 */
export function isDebitedHereAt(
  companyId: string,
  context: Omit<VerdictContext, "liveSchemes">,
): boolean {
  const order: JudgedOrder = { companyId, placedAt: context.at, billedCompanyId: companyId };
  return judgeMandate(order, { ...context, liveSchemes: [] }).kind === "debit";
}

/**
 * Le mandat EFFECTIF d'un bon chez cette entité — `null` s'il n'y en a pas
 * exactement un. Ce que la facture du mois fige (BG-16) : ni le schéma déjà
 * pris, ni le mandat ponctuel consommé, ni le détachement n'y entrent — ils
 * décident du LOT, pas du moyen de paiement que la facture annonce. Une
 * période au virement n'a pas de mandat sur sa facture (K3, BG-16) : `null` ;
 * une facture à la carte non plus.
 */
export function effectiveMandateOf(
  order: JudgedOrder,
  context: Pick<
    VerdictContext,
    "legalEntityId" | "follows" | "mandates" | "collectionForms" | "collectionMeansOf"
  >,
): CollectionMandate | null {
  const payerId = billedPayerOf(order, context.follows);
  return isDebitMeans(context.collectionMeansOf(payerId))
    ? soleMandateOf(order, payerId, context)
    : null;
}

/** Seul le prélèvement a un mandat ; le virement et la carte n'en ont pas (BG-16). */
function isDebitMeans(means: JudgedMeans): boolean {
  switch (means) {
    case "sepa_debit":
      return true;
    case "bank_transfer":
    case "card":
    case "card_link":
      return false;
    default: {
      const unknown: never = means;
      return unknown;
    }
  }
}

function soleMandateOf(
  order: JudgedOrder,
  payerId: string,
  context: Pick<VerdictContext, "legalEntityId" | "mandates" | "collectionForms">,
): CollectionMandate | null {
  const { candidates } = effectiveMandates(order, payerId, context);
  const [mandate, ...others] = candidates;
  if (mandate === undefined || others.length > 0) {
    return null;
  }
  return mandate.creditorId === context.legalEntityId ? mandate : null;
}

/**
 * Les mandats parmi lesquels la commande se prélève, et qui nommer s'il n'y en
 * a aucun. Forme 1 (ou payeur = société) : ceux du payeur. Formes 2 et 3 :
 * ceux du SITE qui nomment ce payeur, et eux seuls — le site a choisi son
 * mandat, débiter le principal en silence est le cas interdit (Hugo,
 * 2026-10-05) ; sans mandat de site, `no_mandate` nomme le site (Q2).
 * Un mandat sans créancier ne rattache à aucune entité : il compte comme absent.
 */
function effectiveMandates(
  order: JudgedOrder,
  payerId: string,
  context: Pick<VerdictContext, "mandates" | "collectionForms">,
): { readonly candidates: readonly CollectionMandate[]; readonly answerable: string } {
  const usable = context.mandates.filter((mandate) => mandate.creditorId !== null);
  const form = context.collectionForms.get(order.companyId) ?? DEFAULT_COLLECTION_FORM;
  if (payerId !== order.companyId && collectsOnSiteMandate(form)) {
    return {
      candidates: usable.filter(
        (mandate) => mandate.companyId === order.companyId && mandate.debtorCompanyId === payerId,
      ),
      answerable: order.companyId,
    };
  }
  return {
    candidates: usable.filter(
      (mandate) => mandate.companyId === payerId && mandate.debtorCompanyId === payerId,
    ),
    answerable: payerId,
  };
}
