import { z } from "zod";

import type { AdminOrderEntryOrigin } from "./admin-order-detail.js";
import type { AdminOrderReviewStamp } from "./order-review.js";

import {
  fulfillmentMethodSchema,
  orderStatusSchema,
  paymentStatusSchema,
  type FulfillmentMethod,
  type FulfillmentSource,
  type OrderOrigin,
  type OrderStatus,
  type OrderSupply,
  type PaymentStatus,
} from "./order.js";
import type { OrderClientele } from "./order-handover.js";
import type { SettlementRegime } from "./order-sheet.js";

/**
 * **La liste staff des commandes** — `GET /admin/orders`.
 *
 * Sortie d'`order.ts` le 2026-10-12 avec la pagination par curseur
 * (`documentation/commandes/back-office/page-commandes.md`, lot C1) : la liste a désormais
 * ses filtres, sa page et sa ligne, qui ne concernent ni le client ni la
 * passation.
 */

/** Ce qu'une commande de rattrapage facture, et la commande qu'elle complète. */
export interface AdminOrderCatchUp {
  /** `supplement` : des articles livrés en plus ; `substitution` : des articles remplacés. */
  readonly kind: "supplement" | "substitution";
  readonly originOrderNumber: string;
}

/**
 * Une commande dans la liste **staff**. Volontairement distincte d'`OrderView` :
 * un commercial parcourt des dizaines de lignes, il lui faut **qui a commandé**
 * — que la vue client n'a aucune raison de porter, le client se connaissant — et
 * pas les lignes d'articles, qu'il ne lit qu'après avoir ouvert.
 */
export interface AdminOrderRow {
  readonly id: string;
  readonly orderNumber: string;
  /** ISO. Passée le. */
  readonly placedAt: string;
  readonly status: OrderStatus;
  /**
   * Qui a annulé, sur une commande annulée : l'équipe ou le client. `null` :
   * pas annulée, ou annulée automatiquement. Facultatif dans le TYPE pour les
   * fixtures ; le serveur l'émet toujours.
   */
  readonly cancelledBy?: "staff" | "customer" | null;
  /**
   * **Hors plan** (lot O3, `plan-reglages-commandes.md` §8.3) : reçue par
   * l'équipe pour une journée dont le plan était déjà arrêté, et pas encore
   * reprise au fournil (toujours `placed`). Le geste : reprendre la journée.
   */
  readonly offPlan: boolean;
  /**
   * **Sur stock** (`shelf`, plan du jour J, lot L6) : prise dans la vitrine de
   * son point, aujourd'hui — jamais fabriquée pour elle ; `planned` sinon.
   */
  readonly supply: OrderSupply;
  /**
   * **Manque signalé — décision attendue** (lot E6a,
   * plan E6 (`documentation/commandes/bon-de-livraison.md`) § 3) : l'instant ISO du
   * signalement en vigueur au colisage, `null` = aucun.
   */
  readonly shortfallReportedAt: string | null;
  readonly paymentStatus: PaymentStatus;
  /**
   * Le régime de règlement, calculé au serveur (`settlementRegimeOf`) : seul
   * il distingue une commande à régler à la caisse de la boutique
   * (`shop_till`) d'une commande au compte — les deux sont `not_required`.
   */
  readonly settlement: SettlementRegime;
  readonly fulfillmentMethod: FulfillmentMethod;
  /**
   * Le jour de retrait ou de livraison, `AAAA-MM-JJ` — `null` sur une commande
   * qui n'en a pas demandé (antérieure à l'obligation).
   */
  readonly fulfillmentDay: string | null;
  /**
   * QUI a commandé, figé à la passation : `pro` ou `public`. `null` = commande
   * d'avant la distinction, jamais rattrapée (« sans société » ne voulait pas
   * dire public) — cf. `HandoverQueueEntryView.clientele`.
   */
  readonly clientele: OrderClientele | null;
  /**
   * Le site d'un retrait, figé dans le snapshot du point de retrait (lot S2) ;
   * `null` pour une livraison ou un retrait d'avant S2. Sert à la couleur
   * logistique de la liste staff, lue à l'affichage dans la palette des sites.
   */
  readonly siteId: string | null;
  /**
   * Le nom du point de retrait FIGÉ à la commande (`pickup_address.label`) ;
   * `null` pour une livraison ou un snapshot illisible. Dit le lieu d'un
   * retrait dont le snapshot n'a pas de `siteId`.
   */
  readonly pickupLabel: string | null;
  /**
   * L'heure du service — la fenêtre ou le créneau figé sur la commande, AVEC
   * sa provenance : un `default` est une heure d'ouverture recopiée, pas une
   * promesse (cf. `HandoverQueueWindow`). `null` : rien de figé.
   */
  readonly fulfillmentWindow: {
    readonly start: string | null;
    readonly end: string;
    readonly source: FulfillmentSource;
  } | null;
  /**
   * Sous-total **HT** et **TVA**, en centimes — la décomposition que réclame la
   * comptabilité. Ils vivent déjà sur la commande ; les taire dans la liste
   * obligeait à ouvrir chaque commande pour reporter un mois.
   */
  readonly subtotalCents: number;
  readonly vatCents: number;
  readonly totalCents: number;
  /**
   * Qui a commandé, en clair : la raison sociale, ou la personne quand la
   * commande est **zéro friction** (sans entreprise). Résolu au serveur — c'est
   * une jointure, pas une affaire d'écran.
   */
  readonly customerLabel: string;
  /** `null` = commande personnelle, sans entreprise. */
  readonly companyId: string | null;
  /**
   * La société sous le nom où elle se reconnaît (`companyDisplayName` :
   * l'enseigne, à défaut la raison sociale), `null` sans entreprise. C'est ce
   * qui distingue deux sites d'un même principal, qui partagent souvent la
   * raison sociale.
   */
  readonly companyDisplayName: string | null;
  /**
   * Le compte principal d'un sous-compte, sous le nom où il se reconnaît ;
   * `null` : la société n'est le site d'aucun principal, ou pas de société.
   * Facultatif : un serveur plus ancien ne le sert pas.
   */
  readonly parentCompanyDisplayName?: string | null;
  /**
   * La référence de commande donnée par le client, `null` sans référence —
   * celle que le client cite quand il appelle. Facultatif : un serveur plus
   * ancien ne la sert pas.
   */
  readonly externalOrderNumber?: string | null;
  /**
   * La commande est le complément d'un geste commercial : le numéro de la
   * commande dont elle refacture des articles. Absent : elle ne l'est pas, ou
   * le serveur est plus ancien.
   */
  readonly gestureOnOrderNumber?: string;
  /**
   * « Repris sur ORD-… » : ce complément de geste commercial a été ramené sur le
   * bon de cette commande, et annulé en doublon d'elle. Absent : il ne l'est pas,
   * ou le serveur est plus ancien.
   */
  readonly movedToOrderNumber?: string;
  /**
   * La commande est un **rattrapage** : écrite après la remise d'une autre,
   * pour facturer ce qui a été livré sans avoir été saisi. Un geste commercial
   * n'en est pas un ici : il se lit par `gestureOnOrderNumber`. Absent : elle ne
   * l'est pas, ou le serveur est plus ancien.
   */
  readonly catchUp?: AdminOrderCatchUp;
  /**
   * Par quelle porte elle est entrée — cf. {@link OrderOrigin}. Remplace le
   * booléen `fromSubscription` : deux façons de dire la provenance sur la même
   * ligne finissaient par se contredire dès qu'une troisième porte s'ouvrait,
   * et c'est précisément ce qui vient d'arriver avec la saisie par l'équipe.
   */
  readonly origin: OrderOrigin;
  /** D'où vient la saisie de l'équipe — cf. `AdminOrderView.entryOrigin`. */
  readonly entryOrigin: AdminOrderEntryOrigin | null;
  /**
   * **Le visa en cours** (plan du visa des commandes) — qui l'a posé et
   * quand ; `null` : aucun. Facultatif : un serveur plus ancien ne le sert pas.
   */
  readonly review?: AdminOrderReviewStamp | null;
  /** La commande a été révisée après son visa en cours (« modifiée depuis le visa »). */
  readonly revisedSinceReview?: boolean;
}

/**
 * Une page de la liste, la plus récente en tête.
 *
 * `nextCursor` est **opaque** : l'écran le renvoie tel quel en `cursor` pour la
 * page suivante, et `null` dit qu'il n'y en a plus. Le curseur désigne la
 * dernière ligne rendue (passée le, puis identifiant) : une commande passée
 * entre deux pages ne décale rien — elle est plus récente que le curseur, donc
 * absente des pages suivantes, et aucune ligne n'est rendue deux fois.
 */
export interface AdminOrdersPage {
  readonly rows: readonly AdminOrderRow[];
  readonly nextCursor: string | null;
  /**
   * Combien de commandes répondent aux filtres, toutes pages confondues — ce
   * que compte un paginateur numéroté (`page`). Le curseur n'y entre pas : le
   * total est celui de la liste, pas de ce qui reste après la page lue.
   */
  readonly total: number;
}

/** Le filtre de clientèle — les deux valeurs de {@link OrderClientele}. */
export const adminOrderClienteleSchema = z.enum([
  "pro",
  "public",
]) satisfies z.ZodType<OrderClientele>;

/**
 * Un jour de Paris, `AAAA-MM-JJ`. La forme seulement : un jour qui n'existe pas
 * au calendrier est refusé par le serveur en le nommant.
 */
const parisDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "jour attendu au format AAAA-MM-JJ");

/**
 * Les listes du back-office : les commandes, les tentatives abandonnées, ou
 * les commandes **à vérifier** (`to_review`, plan du visa des commandes) —
 * cette dernière refusée par le serveur sans `b2b_order_review:read`.
 */
export const ADMIN_ORDER_LIST_VIEWS = ["orders", "abandoned_attempts", "to_review"] as const;
export const adminOrderListViewSchema = z.enum(ADMIN_ORDER_LIST_VIEWS);
export type AdminOrderListView = z.infer<typeof adminOrderListViewSchema>;

/**
 * L'ordre de la liste. `placed_desc`, le défaut : la plus récente en tête.
 * `fulfillment_*` : par jour de retrait ou de livraison, les commandes sans
 * jour en dernier. `customer_*` : par le nom que la liste affiche (l'enseigne,
 * sinon la raison sociale, sinon la personne).
 */
export const ADMIN_ORDER_SORTS = [
  "placed_desc",
  "placed_asc",
  "fulfillment_desc",
  "fulfillment_asc",
  "customer_asc",
  "customer_desc",
] as const;
export const adminOrderSortSchema = z.enum(ADMIN_ORDER_SORTS);
export type AdminOrderSort = z.infer<typeof adminOrderSortSchema>;

/** La longueur au-delà de laquelle une recherche n'est plus une recherche. */
const SEARCH_MAX_LENGTH = 100;

/**
 * Filtres de la liste staff. `limit` est **borné** : une liste d'administration
 * sans plafond finit par ramener toute la table le jour où le catalogue marche.
 *
 * Les bornes de jour sont **inclusives** des deux côtés et lues à l'heure de
 * Paris : `placedTo=2026-10-12` couvre la journée entière du 12, minuit de
 * Paris compris, jamais minuit UTC.
 */
export const adminOrdersQuerySchema = z
  .object({
    /** Restreint à une entreprise. Absent = toutes, entreprises et personnelles. */
    companyId: z.string().trim().min(1).optional(),
    /**
     * Avec `companyId` : ajoute les commandes de ses sous-comptes ACTUELS
     * (`parent_company_id`). Une vue de suivi, pas d'argent : le payeur à date,
     * c'est le relevé de cycle. Sans `companyId`, sans effet.
     */
    withSubAccounts: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    /** Restreint à un état d'avancement. */
    status: orderStatusSchema.optional(),
    /**
     * `true` : sans les commandes annulées (la case « Masquer les annulées »
     * du back-office, cochée par défaut — Hugo, 2026-11-21). Sans effet sur la
     * vue des tentatives abandonnées, toutes annulées, ni quand `status`
     * demande un état précis.
     */
    hideCancelled: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    /** Restreint à un état du règlement. */
    paymentStatus: paymentStatusSchema.optional(),
    /**
     * `pro` ou `public`. Une commande d'avant la distinction (`clientele` nul en
     * base) ne répond à AUCUN des deux : on ne devine pas après coup qui elle
     * servait.
     */
    clientele: adminOrderClienteleSchema.optional(),
    /** Retrait ou livraison. */
    method: fulfillmentMethodSchema.optional(),
    /** Jour de passation, à l'heure de Paris — bornes incluses. */
    placedFrom: parisDaySchema.optional(),
    placedTo: parisDaySchema.optional(),
    /** Jour de retrait ou de livraison — bornes incluses. */
    fulfillmentFrom: parisDaySchema.optional(),
    fulfillmentTo: parisDaySchema.optional(),
    /**
     * Référence de commande, raison sociale, enseigne, prénom ou nom du client —
     * sans égard à la casse. Plusieurs mots se cumulent : chacun doit se trouver
     * dans l'un de ces champs (« léa martin »).
     */
    q: z.string().trim().min(1).max(SEARCH_MAX_LENGTH).optional(),
    /** Le total TTC exact, en centimes : à qui est ce virement de 49,09 € ? */
    totalCents: z.coerce.number().int().nonnegative().optional(),
    /**
     * Quelle liste lire. Absent ou `orders` : les commandes, SANS les tentatives
     * de règlement par carte abandonnées. `abandoned_attempts` : ces seules
     * tentatives — annulées sans avoir jamais été payées (décidé par Hugo le
     * 2026-11-13 : elles gardent leur numéro, mais se consultent à part).
     * `to_review` : les commandes passées par un client pro seul qui
     * attendent un visa, ou modifiées depuis le leur, tant qu'elles restent à
     * servir : ni remises, ni d'un jour passé.
     */
    view: adminOrderListViewSchema.optional(),
    /** L'ordre de la liste ; absent : `placed_desc`. Un autre ordre exclut le `cursor`. */
    sort: adminOrderSortSchema.optional(),
    /** Le `nextCursor` de la page précédente, tel quel. */
    cursor: z.string().trim().min(1).optional(),
    /**
     * Le numéro de page, à partir de 1 — pagination **numérotée** (2026-10-23,
     * la liste du back-office) : saute `(page - 1) × limit` lignes. Exclusif du
     * `cursor` : deux façons de dire où l'on est se contrediraient.
     */
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .refine((query) => query.page === undefined || query.cursor === undefined, {
    message: "`page` et `cursor` ne se combinent pas : choisir l'un ou l'autre",
    path: ["page"],
  })
  .refine(
    (query) =>
      query.cursor === undefined || query.sort === undefined || query.sort === "placed_desc",
    {
      message: "le `cursor` ne suit que l'ordre par défaut : trier, c'est paginer par `page`",
      path: ["sort"],
    },
  );
export type AdminOrdersQuery = z.infer<typeof adminOrdersQuerySchema>;
