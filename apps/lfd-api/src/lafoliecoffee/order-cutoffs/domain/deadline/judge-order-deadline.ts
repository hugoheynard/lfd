import {
  decideOrderCutoff,
  decideOrderLimit,
  resolveOrderCutoff,
  type LateFeeAdjustment,
  type OrderCutoffDecision,
  type OrderCutoffStatus,
  type OrderCutoffView,
} from "@lfd/contracts";

import type {
  DeadlineSource,
  ExceededItemLimit,
  ItemLimitOfDay,
  ItemOrderLimit,
  LineVerdict,
  OrderDeadlineVerdict,
  WaiverAvailable,
} from "./order-deadline-verdict.js";

/** Un article du panier et la limite que le référentiel lui donne, s'il en donne une. */
export interface DeadlineLine {
  readonly sku: string;
  readonly limit: ItemOrderLimit | null;
}

/** Ce que le juge reçoit, déjà lu : il ne lit rien lui-même. */
export interface DeadlineFacts {
  readonly lines: readonly DeadlineLine[];
  /** Les règles du commerce en vigueur ; seule la générale compte. */
  readonly generalRules: readonly OrderCutoffView[];
  readonly serviceDay: string;
  /** L'instant de la décision. */
  readonly at: Date;
  /** La dérogation ouverte de la société pour cette journée, si la question la considère. */
  readonly waiver: WaiverAvailable | null;
  /**
   * Celui qui demande peut passer outre les limites d'article qui le
   * permettent : l'équipe, avec le droit `lfc_product_limit_override`.
   * Obligatoire : personne n'en hérite par défaut.
   */
  readonly exceedItemLimits: boolean;
  /**
   * Le plancher d'un dépassement, selon le geste. `general_rule_open` (saisie,
   * estimation, avis) : la règle générale pose une limite ce jour-là ET ne
   * ferme pas la ligne — la règle générale est opposée à ce geste.
   * `general_rule_posed` (modification par l'équipe, demande qu'elle
   * applique) : la règle générale pose une limite ce jour-là, sans plus —
   * elle n'est pas opposée à l'équipe en modification, dont la fenêtre est
   * l'inscription au fournil.
   */
  readonly itemLimitFloor: ItemLimitFloor;
  /**
   * La règle générale est-elle opposée à celui qui demande ? `lifted` : elle ne
   * ferme plus rien et n'ouvre aucun rattrapage — donc ni dérogation, ni
   * surtaxe. La limite propre d'un article reste opposée, et se dépasse comme
   * avant l'heure : la règle générale compte alors comme posée. **Absent :
   * opposée.**
   */
  readonly generalRule?: GeneralRuleStance | undefined;
}

/** La règle générale du commerce, opposée ou levée (cf. {@link DeadlineFacts.generalRule}). */
export type GeneralRuleStance = "opposed" | "lifted";

/** Le plancher d'un dépassement de limite de produit (cf. {@link DeadlineFacts.itemLimitFloor}). */
export type ItemLimitFloor = "general_rule_open" | "general_rule_posed";

/** Une décision et ce qui l'a retenue. */
interface Sourced {
  readonly decision: OrderCutoffDecision;
  readonly source: DeadlineSource;
}

/** Du plus permissif au plus fermé — l'ordre dans lequel une décision l'emporte. */
const SEVERITY: Readonly<Record<OrderCutoffStatus, number>> = {
  open: 0,
  grace: 1,
  closed: 2,
};

/**
 * **Juge un panier contre l'heure limite.** Pur : sans port, sans horloge.
 *
 * 🔴 **La plus stricte gagne toujours** (Hugo, 2026-10-21). Chaque ligne est
 * jugée par la plus fermée entre la règle générale du commerce et sa propre
 * limite ; le panier, par la plus fermée de ses lignes. Une limite d'article
 * ne relâche jamais la règle générale.
 *
 * **Seule la règle générale a un rattrapage** : une limite d'article ferme
 * sèchement à son heure, même si une grâce est encore rangée sur l'article.
 *
 * **Un panier ne se découpe pas** : la plus fermée de ses lignes décide pour
 * tout le panier. Un panier vide n'oppose rien ; il est refusé ailleurs, et
 * pas pour l'heure.
 *
 * **Aucune limite nulle part : tout passe.** Une plateforme qui n'a rien
 * réglé ne refuse pas au nom d'une limite que personne n'a posée.
 *
 * La dérogation n'est retenue que dans le rattrapage — le type ne la porte
 * que là. La surtaxe s'y ajoute par {@link priceLateness}, une fois son
 * réglage lu : le juge ne le lit pas, pour qu'une commande à l'heure ne le
 * fasse pas lire.
 */
export function judgeOrderDeadline(facts: DeadlineFacts): OrderDeadlineVerdict {
  const general = generalDecision(facts);
  // Levée, la règle ne juge plus ; sa limite posée reste le plancher d'un dépassement.
  const opposedGeneral = facts.generalRule === "lifted" ? NOTHING_SOURCED : general;
  const lines = new Map<string, LineVerdict>();
  const exceeded: ExceededItemLimit[] = [];
  let strictest: Sourced = facts.lines.length === 0 ? NOTHING_SOURCED : opposedGeneral;
  for (const line of facts.lines) {
    const own = itemDecision(line.limit, facts);
    const passed = exceededBy(line, own, general, facts);
    if (passed !== null) {
      exceeded.push(passed);
    }
    // Une limite dépassée ne juge plus la ligne : la règle générale seule.
    const opposed = passed === null ? own : NOTHING_SOURCED;
    strictest = stricterOf(strictest, opposed);
    const judged = stricterOf(opposedGeneral, opposed);
    lines.set(line.sku, {
      status: judged.decision.status,
      source: judged.source,
      limit: judged.decision.limit,
      itemStatus: own.decision.status,
      itemLimit: itemLimitOfDay(line, own),
      exceeded: passed !== null,
      exceedable: isExceedable(line, general, facts),
    });
  }
  return verdictOf(strictest, lines, facts.waiver, exceeded);
}

/**
 * **La ligne dépasse-t-elle sa limite d'article ?** Il faut tout à la fois :
 *
 * - que celui qui demande le puisse (l'équipe, avec le droit) ;
 * - que le produit le permette (sa case, décidée au référentiel) ;
 * - que la règle générale **pose une limite ce jour-là** — le plancher. Sans
 *   elle, passer outre ne laisserait aucune limite, et un dépassement remplace
 *   une limite par une autre, jamais par rien (Hugo, 2026-11-19 : « on essaye
 *   d'avoir un comportement prévisible ») ;
 * - que la limite d'article ait fermé la ligne, et que la règle générale, elle,
 *   ne la ferme pas : une ligne fermée de toute façon n'a rien à dépasser.
 */
function exceededBy(
  line: DeadlineLine,
  own: Sourced,
  general: Sourced,
  facts: DeadlineFacts,
): ExceededItemLimit | null {
  const ofDay = itemLimitOfDay(line, own);
  if (
    ofDay === null ||
    !isExceedable(line, general, facts) ||
    (generalMustBeOpen(facts) && general.decision.status === "closed") ||
    own.decision.status !== "closed"
  ) {
    return null;
  }
  return { sku: line.sku, ...ofDay };
}

/** Le plancher exige-t-il une règle générale encore ouverte ? Jamais quand elle est levée. */
function generalMustBeOpen(facts: DeadlineFacts): boolean {
  return facts.itemLimitFloor === "general_rule_open" && facts.generalRule !== "lifted";
}

/** La limite propre de la ligne ce jour-là, telle qu'elle juge : rattrapage 0. */
function itemLimitOfDay(line: DeadlineLine, own: Sourced): ItemLimitOfDay | null {
  const limit = own.decision.limit;
  if (line.limit === null || limit === null) {
    return null;
  }
  return {
    rule: { daysBefore: line.limit.daysBefore, time: line.limit.time, graceMinutes: 0 },
    limit,
  };
}

/**
 * Les trois clés du dépassement, sans regarder l'instant : la capacité de
 * celui qui demande, la case du produit, le plancher de la règle générale.
 */
function isExceedable(line: DeadlineLine, general: Sourced, facts: DeadlineFacts): boolean {
  return (
    facts.exceedItemLimits &&
    line.limit !== null &&
    line.limit.staffMayExceed &&
    general.decision.limit !== null
  );
}

/**
 * **La règle générale seule, rattrapage compris** — la question de la relance
 * de règlement : un client dans son rattrapage n'a pas payé à l'heure. Sans
 * règle, ou sur une heure qui n'existe pas ce jour-là : `open`.
 */
export function generalRuleStatus(
  generalRules: readonly OrderCutoffView[],
  serviceDay: string,
  at: Date,
): OrderCutoffStatus {
  return decideOrderCutoff(generalRules, serviceDay, at).status;
}

/**
 * L'instant limite de la règle générale seule pour une journée — la limite,
 * pas la fin du rattrapage. `null` : aucune règle, ou heure inexistante ce
 * jour-là.
 */
export function generalRuleLimit(
  generalRules: readonly OrderCutoffView[],
  serviceDay: string,
  at: Date,
): Date | null {
  return decideOrderCutoff(generalRules, serviceDay, at).limit;
}

/**
 * La surtaxe d'un verdict en rattrapage dont une dérogation ferait passer.
 * Sans dérogation, ou sans réglage, rien : rattraper sans facturer est un
 * choix valable, et inventer un montant facturerait une décision que personne
 * n'a prise.
 */
export function priceLateness(
  verdict: OrderDeadlineVerdict,
  setting: LateFeeAdjustment | null,
): OrderDeadlineVerdict {
  if (verdict.kind !== "grace" || verdict.waiver === null || setting === null) {
    return verdict;
  }
  return { ...verdict, lateFee: setting };
}

/** Une décision qui n'oppose rien. */
const NOTHING: OrderCutoffDecision = { status: "open", rule: null, limit: null, graceEnd: null };
const NOTHING_SOURCED: Sourced = { decision: NOTHING, source: "none" };

function generalDecision(facts: DeadlineFacts): Sourced {
  const decision = decideOrderCutoff(facts.generalRules, facts.serviceDay, facts.at);
  return {
    decision,
    source: resolveOrderCutoff(facts.generalRules) === null ? "none" : "general_rule",
  };
}

function itemDecision(limit: ItemOrderLimit | null, facts: DeadlineFacts): Sourced {
  if (limit === null) {
    return NOTHING_SOURCED;
  }
  // Une limite d'article n'a JAMAIS de rattrapage (Hugo, 2026-10-21) : forcé
  // ici, parce qu'une grâce encore rangée sur l'article ne se rafraîchit
  // qu'au prochain fait de règles.
  const decision = decideOrderLimit({ ...limit, graceMinutes: 0 }, facts.serviceDay, facts.at);
  return { decision, source: decision.limit === null ? "none" : "item_limit" };
}

/**
 * La plus fermée de deux décisions. À état égal en rattrapage, celle dont la
 * fin tombe la première : c'est elle qui refusera. À égalité ouverte, celle
 * dont la limite tombe la première (une limite `null` n'oppose rien) : c'est
 * l'heure que l'avis annonce. Sinon, la première gardée.
 */
function stricterOf(a: Sourced, b: Sourced): Sourced {
  const [da, db] = [a.decision, b.decision];
  if (SEVERITY[db.status] !== SEVERITY[da.status]) {
    return SEVERITY[db.status] > SEVERITY[da.status] ? b : a;
  }
  if (da.status === "grace" && da.graceEnd !== null && db.graceEnd !== null) {
    return db.graceEnd.getTime() < da.graceEnd.getTime() ? b : a;
  }
  if (da.status === "open" && db.limit !== null) {
    return da.limit === null || db.limit.getTime() < da.limit.getTime() ? b : a;
  }
  return a;
}

function verdictOf(
  retained: Sourced,
  lines: ReadonlyMap<string, LineVerdict>,
  waiver: WaiverAvailable | null,
  exceeded: readonly ExceededItemLimit[],
): OrderDeadlineVerdict {
  const bounds = {
    limit: retained.decision.limit,
    graceEnd: retained.decision.graceEnd,
    source: retained.source,
    lines,
    exceeded,
  };
  switch (retained.decision.status) {
    case "open":
      return { kind: "open", ...bounds };
    case "grace":
      return {
        kind: "grace",
        // Une dérogation n'ouvre qu'un rattrapage qui a une fin : celui que la
        // règle générale accorde.
        waiver: retained.decision.graceEnd === null ? null : waiver,
        lateFee: null,
        ...bounds,
      };
    case "closed":
      return { kind: "closed", ...bounds };
  }
}
