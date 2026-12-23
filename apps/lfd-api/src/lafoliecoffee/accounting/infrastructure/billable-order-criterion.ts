import { instantToLocal } from "@lfd/contracts";

import type { Prisma } from "../../../platform/database/client/client.js";

/**
 * **Soldée** (lot E6c2, plan
 * plan E6c2 (`documentation/commandes/bon-de-livraison.md`)
 * § 4.4) : ses montants facturables sont posés. Ajouté à l'assiette de la
 * facture et du lot SEULEMENT — jamais à {@link accountOrderWhere}, que les
 * bons à constater et les bons à venir du cycle partagent : une commande
 * remise mais non soldée doit y rester visible.
 */
const SETTLED = {
  billableTotalCents: { not: null },
} as const satisfies Prisma.OrderWhereInput;

/**
 * **L'assiette, écrite une seule fois** : « ce bon passé au compte a été
 * SOLDÉ pendant `[from, to[` » — jour de livraison, pas jour de commande,
 * depuis le lot ZL (plan `plan-zero-faille.md`, §12, Hugo 2026-10-22) ; le
 * jour du SOLDE (`settled_on`, la dernière remise) depuis E6c2 (Q-E6-3 : une
 * commande se facture au mois de son solde). Pour une commande à un BL
 * complet, `settled_on` est la recopie de `received_on` (pré-condition du
 * runbook) : rien ne change de mois.
 *
 * ## Les critères, et ce que chacun évite
 *
 * | Critère                                              | Ce qu'il évite                                              |
 * | ---------------------------------------------------- | ----------------------------------------------------------- |
 * | `payment_status='not_required'`                      | prélever ce qui a déjà été réglé par carte                  |
 * | `total_cents > 0` OU `intended_settlement='account'` | 🔴 les commandes GRATUITES, qui sont aussi `not_required`   |
 * | `offer_nature IS NULL`                               | facturer une offerte ou une commande interne (total nul)    |
 * | `settlement_venue IS NULL`                           | facturer ce que la caisse de la boutique encaisse           |
 * | `status <> 'cancelled'`                              | prélever ce qui n'a rien produit                            |
 * | `company_id IS NOT NULL`       | un bon sans société, que le compte refuse de toute façon        |
 * | `settled_on` dans la fenêtre   | facturer un bon pas encore soldé, ou dans le mauvais mois       |
 * | `billable_total_cents` posé    | facturer ce qui n'est pas parti (le solde n'est pas posé)       |
 *
 * ## Pourquoi la livraison, et pas la commande
 *
 * Pour une livraison de biens, le fait générateur ET l'exigibilité de la TVA
 * sont la livraison (CGI art. 269-1-a et 269-2-a), et une facture
 * récapitulative couvre les livraisons d'un mois civil (CGI art. 289-I-3).
 * Sous `created_at`, un bon commandé le 30 pour le 5 tombait dans la facture
 * du mois de sa commande. `received_on` est posé une fois, à la première
 * remise (`MarkOrderFulfilledHandler` ; la base refuse l'une sans l'autre) :
 * un bon non livré n'est dans AUCUNE assiette — il n'est ni facturé, ni prélevé, et figure dans les
 * « Bons à constater » une fois son jour passé.
 *
 * ## Jour à jour, à Paris
 *
 * `settled_on` est un JOUR de Paris (`@db.Date`) ; les bornes sont des
 * instants (une clôture est un minuit de Paris, le plancher peut tomber en
 * journée). On compare donc des jours : `[jour(from), jour(to)[`, chacun lu à
 * Paris. Une clôture du 1er novembre à 00h00 exclut le 1er et garde le 31.
 *
 * ## « Jamais facturé », « jamais prélevé » : PAS ici
 *
 * La facture lit `[plancher, clôture[` et retire en mémoire les bons qui ont
 * déjà une ligne `invoice_order` 380 (`PrismaMonthlyInvoicingReader`) ; le
 * lot lit la même fenêtre et retire ceux dont l'encaissement n'est plus
 * ouvert. C'est ce qui fait partir un bon livré le 31 mais constaté le 1er
 * dans la facture suivante (Q-L2), sans le perdre ni le compter deux fois
 * (index unique `invoice_order_invoiced_once`). Mis ici, « jamais facturé »
 * viderait le lot : il se constitue APRÈS la facture, sur des bons facturés.
 *
 * 🔴 Le total seul ne dit pas « au compte ». `Order.deferPayment()` est appelé
 * dès que la carte n'est pas requise OU que le total est nul : **toute commande
 * à zéro euro devient `not_required`**, terme ou pas. Une commande à zéro
 * n'est au compte que si sa passation l'a VOULUE au compte
 * (`intended_settlement = 'account'`, voir `commandes-a-zero-et-offertes.md`,
 * § 2) : une vente ramenée à zéro par une remise se facture et se pointe ;
 * un panier gratuit, une commande d'avant la colonne (`NULL`), non. Les
 * offertes et les commandes à régler en boutique sont écartées par leur nom :
 * elles aussi sont `not_required`, et l'une comme l'autre peut être à zéro.
 *
 * Un bon à montant facturable nul est dans l'assiette : sa facture le porte,
 * et sa ligne d'encaissement est `nothing_due` (jamais prélevé).
 *
 * Ces critères sont la traduction SQL du régime `account` de
 * `settlementRegimeOf` (`lafoliecoffee/orders/domain/services/settlement-regime.ts`),
 * que la fiche de commande et les courriels lisent. Les deux changent ensemble.
 *
 * ⚠️ Le terme mensuel de la société n'est **délibérément pas** consulté : ce
 * qui rend une commande prélevable est la décision prise à SA passation
 * (décision de Hugo, 2026-09-10).
 *
 * Nos restaurants non plus n'y sont pas écartés : leur payeur se juge en
 * mémoire, après `billedPayerOf` (`InHousePayersReader`,
 * `restaurants-maison.md` § 4).
 *
 * Partagé par les lecteurs de l'assiette — la facture, l'aperçu du lot, la
 * constitution et l'état d'encaissement (relu le 2026-10-22) : deux copies du
 * critère finiraient par diverger. Le relevé et le dossier n'y lisent plus
 * une fenêtre : ils suivent la facture (`cycle-order-membership.ts`), et
 * partagent `accountOrderWhere`.
 */
export function billableOrderWhere(from: Date, to: Date): Prisma.OrderWhereInput {
  return {
    ...accountOrderWhere(),
    ...SETTLED,
    settledOn: { gte: parisDayOf(from), lt: parisDayOf(to) },
  };
}

/**
 * Les bons de la fenêtre REMIS mais pas soldés — ceux que l'assiette écarte
 * faute de montants facturables. Le lecteur les trie avec
 * {@link AWAITING_REMAINDER_SELECT} : en attente de leur reste (signalés,
 * hors facture) ou anomalie (le bloqueur d'émission les nomme) — § 1 du plan
 * E6c2. Ils ne disparaissent jamais en silence de la facture.
 */
export function unsettledWhere(from: Date, to: Date): Prisma.OrderWhereInput {
  return {
    ...accountOrderWhere(),
    billableTotalCents: null,
    receivedOn: { gte: parisDayOf(from), lt: parisDayOf(to) },
  };
}

/** Les BL encore à remettre : ni remis, ni annulés. */
const PENDING_NOTE_STATUSES = ["planned", "prepared"] as const;

/** Le sort du reste quand tout est dit : rien n'est plus attendu. */
const ABANDONED_REMAINDER = "abandoned";

/** Ce qu'il faut lire d'un bon non soldé pour savoir s'il attend un reste. */
export const AWAITING_REMAINDER_SELECT = {
  // Toutes les décisions de la commande, une par envoi (plan E7 reliquat, LB).
  shortfallDecisions: { select: { remainder: true } },
  _count: { select: { deliveryNotes: { where: { status: { in: [...PENDING_NOTE_STATUSES] } } } } },
} as const satisfies Prisma.OrderSelect;

/**
 * Un reste est encore attendu : une décision « à relivrer » (E7) sur l'un de
 * ses envois, ou un BL ni remis ni annulé. Sinon, un bon remis sans solde est
 * une anomalie.
 */
export function awaitsRemainder(row: {
  readonly shortfallDecisions: readonly { readonly remainder: string }[];
  readonly _count: { readonly deliveryNotes: number };
}): boolean {
  return (
    row.shortfallDecisions.some((decided) => decided.remainder !== ABANDONED_REMAINDER) ||
    row._count.deliveryNotes > 0
  );
}

/**
 * La même assiette, sans borne haute : soldé depuis `from`. Pour juger UN bon
 * à l'instant (l'état d'encaissement) — un bon soldé aujourd'hui y est.
 */
export function billableSinceWhere(from: Date): Prisma.OrderWhereInput {
  return {
    ...accountOrderWhere(),
    ...SETTLED,
    settledOn: { gte: parisDayOf(from) },
  };
}

/**
 * Un bon passé AU COMPTE et vivant, livré ou non — l'assiette sans sa
 * fenêtre. Les « Bons à constater » en partent, avec
 * {@link cardOrderAwaitingInvoiceWhere} : ce sont ceux qui y entreront dès
 * qu'on aura constaté leur remise.
 */
export function accountOrderWhere(): Prisma.OrderWhereInput {
  return {
    paymentStatus: "not_required",
    status: { not: "cancelled" },
    companyId: { not: null },
    offerNature: null,
    // `shop_till` est la seule valeur du lieu : `NULL` = réglée chez nous.
    settlementVenue: null,
    // Sous `AND` : un appelant étale ce critère à côté de son propre `OR`.
    AND: [ACCOUNT_SALE],
  };
}

/** Une vente au compte : un total positif, ou un total nul voulu au compte. */
const ACCOUNT_SALE = {
  OR: [{ totalCents: { gt: 0 } }, { intendedSettlement: "account" }],
} as const satisfies Prisma.OrderWhereInput;

/**
 * Une commande pro encaissée par carte et vivante : sa facture acquittée
 * attend la remise, comme celle d'un bon au compte (`outsideCardInvoicing`,
 * `domain/services/card-invoicing.ts`). Hors de l'assiette du mois : jamais
 * prélevée, jamais sur une facture de période.
 */
export function cardOrderAwaitingInvoiceWhere(): Prisma.OrderWhereInput {
  return {
    paymentStatus: "paid",
    status: { not: "cancelled" },
    companyId: { not: null },
    // `NULL` : une commande d'avant la colonne, pro puisqu'elle a une société.
    OR: [{ clientele: "pro" }, { clientele: null }],
    totalCents: { gt: 0 },
  };
}

/**
 * Une commande de particulier payée en ligne et vivante : sa vente
 * (`retail-sales/`) attend la remise, comme la facture d'un pro. Écartées,
 * parce que leur remise n'enregistrerait aucune vente : l'offerte, et celle
 * réglée à la caisse de la boutique (la seule qui puisse être « non retirée »).
 */
export function retailOrderAwaitingSaleWhere(): Prisma.OrderWhereInput {
  return {
    paymentStatus: "paid",
    status: { not: "cancelled" },
    clientele: "public",
    offerNature: null,
    settlementVenue: null,
    totalCents: { gt: 0 },
  };
}

/**
 * **L'assiette de la facture regroupée d'un pro qui paie par carte**
 * (`plan-facture-carte-regroupee.md`, § 3.4, § 8.5), écrite une fois, à côté
 * de {@link billableOrderWhere} et jamais mélangée à elle : une facture ne
 * mêle jamais commandes au compte (prélevées) et commandes carte
 * (acquittées). Commandes pro (`clientele` nul : d'avant la colonne, pro
 * puisqu'elles ont une société), carte ENCAISSÉE (`paid`, `refunded`), non
 * annulées, à total positif, SOLDÉES dans `[jour(from), jour(to)[` à Paris.
 *
 * Les filtres sont ceux de la facture par commande, pas ceux de la facture
 * au compte : ni pointage, ni propositions, ni devis — l'argent y est déjà
 * encaissé (§ 8.5). « Sans 380 » se lit à part (`invoice_order` ne déclare
 * pas de relation vers `orders`) ; les restaurants maison s'écartent sur le
 * payeur, en mémoire, comme pour la facture de période.
 */
export function cardGroupedOrderWhere(from: Date, to: Date): Prisma.OrderWhereInput {
  return {
    paymentStatus: { in: ["paid", "refunded"] },
    status: { not: "cancelled" },
    companyId: { not: null },
    totalCents: { gt: 0 },
    ...SETTLED,
    settledOn: { gte: parisDayOf(from), lt: parisDayOf(to) },
    // Sous `AND` : un appelant étale ce critère à côté de son propre `OR`.
    AND: [{ OR: [{ clientele: "pro" }, { clientele: null }] }],
  };
}

/**
 * Les commandes rattachées à un payeur par TOUS les chemins : passées par
 * lui, facturées à lui, par un de ses sites (principal, parent, suivi de
 * facturation). Large : le payeur facturé de chaque commande se confirme
 * ensuite par `billedPayerOf`.
 */
export function ordersOfPayerWhere(payerCompanyId: string): Prisma.OrderWhereInput {
  return {
    OR: [
      { companyId: payerCompanyId },
      { billedCompanyId: payerCompanyId },
      { principalCompanyId: payerCompanyId },
      { company: { parentCompanyId: payerCompanyId } },
      { company: { follows: { some: { parentId: payerCompanyId } } } },
    ],
  };
}

/** Le jour de Paris d'un instant, sous la forme d'une colonne `@db.Date`. */
function parisDayOf(instant: Date): Date {
  return dayColumnOf(instantToLocal(instant).day);
}

/** Un jour `AAAA-MM-JJ` sous la forme d'une colonne `@db.Date` (minuit UTC). */
export function dayColumnOf(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}
