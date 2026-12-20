import type { SaleUnit } from "@lfd/money";

import type { ServiceDay } from "../../day/domain/value-objects/service-day.value-object.js";

/**
 * **Une option d'une ligne** (« dont 2 tranchés »,
 * `documentation/catalogue/plan-options-de-commande.md`, § 3.4) : le nom du
 * groupe et le libellé du choix tels que la commande les a figés, et combien
 * d'unités de la ligne les portent — au poids, les grammes de toute la ligne.
 * Le fournil la recopie et l'affiche ; il ne compte rien de plus à cause
 * d'elle.
 */
export interface ProductionLineOption {
  readonly groupName: string;
  readonly choiceLabel: string;
  readonly quantity: number;
}

/**
 * Une ligne d'une commande, **telle que le fournil en a besoin**.
 *
 * Aucun montant, et ce n'est pas une omission : le fournil fabrique, il ne
 * facture pas. L'absence est portée par le TYPE — il n'y a pas de champ à
 * laisser vide — et c'est ce qui rend impossible qu'un prix arrive un jour sur
 * une feuille d'atelier par un `...spread` distrait.
 */
export interface ProducibleLine {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces, ou des GRAMMES si `saleUnit = "weight"` — toujours un entier. */
  readonly quantity: number;
  /**
   * L'unité de la ligne, recopiée de la commande (plan
   * `documentation/pricing/vente-au-poids.md`, P6). Obligatoire : une
   * quantité sans unité ne doit plus pouvoir traverser une frontière — 1 250
   * grammes lus comme des pièces feraient cuire 1 250 articles.
   */
  readonly saleUnit: SaleUnit;
  /**
   * **Sur mesure**, tel que la ligne de commande l'a scellé à la passation
   * (plan `documentation/catalogue/le-sur-mesure.md`, M2) — le
   * fournil le recopie, il ne le relit jamais au catalogue. `null` = ligne
   * d'avant le marqueur : on ne savait pas, et le papier n'en dit rien.
   */
  readonly madeToOrder: boolean | null;
  /**
   * Les options de la ligne, dans l'ordre du référentiel. Absent ou `[]` =
   * aucune : le compte à produire ne change pas, seule la mention s'ajoute.
   */
  readonly options?: readonly ProductionLineOption[];
}

/**
 * **Qui commande** : `pro` (passée pour une société) ou `public`. Le commerce
 * la tranche (`clienteleOf`), le fournil la recopie sans la recalculer.
 */
export type Clientele = "pro" | "public";

/** L'adresse d'acheminement, en champs postaux — de quoi l'écrire en lignes. */
export interface SheetAddress {
  readonly line1: string;
  readonly line2: string;
  readonly postalCode: string;
  readonly city: string;
}

/** La fenêtre convenue, `HH:mm`. `start: null` = « avant `end` ». */
export interface SheetWindow {
  readonly start: string | null;
  readonly end: string;
}

/**
 * Qui appeler en livrant. `holder` = le détenteur du compte, repli quand rien
 * n'a été convenu sur la commande ; `phone` peut être vide.
 */
export interface SheetContact {
  readonly source: "order" | "holder";
  readonly name: string;
  readonly phone: string;
}

/**
 * **La récupération de contenant** de l'adresse livrée, figée à l'arrêt
 * (décidé par Hugo le 2026-12-06) : à une heure fixe (`fixed`), dans un
 * créneau (`slot`, de `pickupTime` à `pickupEnd`) ou avant une échéance
 * (`deadline`), le jour de la journée ou le lendemain. Heures `HH:mm`. Une
 * consigne imprimée en fin de dossier, rien de plus.
 */
export interface SheetCrate {
  readonly mode: "fixed" | "slot" | "deadline";
  /** L'heure fixe, le début du créneau, ou l'échéance. */
  readonly pickupTime: string;
  /** La fin du créneau ; `null` hors créneau. */
  readonly pickupEnd: string | null;
  readonly pickupDay: "same_day" | "next_day";
}

/** Les genres de règlement que le comptoir distingue : encaisse-t-il ? */
export const SHEET_SETTLEMENT_KINDS = ["to_collect", "prepaid", "online", "account"] as const;

export type SheetSettlementKind = (typeof SHEET_SETTLEMENT_KINDS)[number];

/**
 * **Ce que la colonne Règlement du tableau des retraits dit au comptoir** —
 * `to_collect` (« À régler », il encaisse), `prepaid`, `online` ou `account`
 * — avec le libellé déjà composé par le commerce (« Prépayé Weezevent
 * n° 8841 »). Aucun montant : le fournil met en page, il ne choisit rien.
 */
export interface SheetSettlement {
  readonly kind: SheetSettlementKind;
  readonly label: string;
}

/**
 * **Ce que le bon de commande imprime, au-delà de l'étiquette** — figé à
 * l'arrêt pour que le dossier envoyé soit le même papier que l'impression de
 * l'écran (plan `documentation/fournil/dossier-prod-du-jour.md`, E1b,
 * décision de Hugo du 2026-10-06 : « fige les champs à l'arrêt »).
 *
 * Tout est déjà RÉSOLU par le commerce : l'enseigne contre la raison sociale,
 * le contact contre le détenteur, le point nommé. Le fournil met en page, il
 * ne choisit rien. Aucun montant, comme le reste du port.
 *
 * Le numéro de révision n'y est pas : une commande inscrite au fournil ne se
 * modifie plus — la modification s'arrête à l'inscription (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.3 « Les règles », R1 ; vérifié le 2026-10-23 dans
 * `order-revising.service.ts`). Ce que le fournil fige est donc la dernière
 * révision, et elle ne bouge plus.
 */
export interface OrderSheetDetails {
  /** L'enseigne, `""` sans enseigne. */
  readonly tradeName: string;
  /** La raison sociale — ou la personne, sur une commande sans société. */
  readonly legalName: string;
  /** Le point de retrait NOMMÉ, quand c'en est un. */
  readonly pickupLabel: string | null;
  /** L'adresse qui correspond au mode, `null` si la commande n'en a figé aucune. */
  readonly address: SheetAddress | null;
  readonly window: SheetWindow | null;
  readonly contact: SheetContact | null;
  readonly signatureRequired: boolean;
  /** La note du client, `""` sans note. */
  readonly note: string;
  /** Passée par un abonnement — la seule origine qui apprend quelque chose au fournil. */
  readonly recurring: boolean;
  /**
   * La référence de commande donnée par le client (son bon de commande),
   * `null` sans référence. Figée à l'arrêt comme le reste : une correction
   * après l'arrêt ne réimprime pas la feuille, elle ne change pas la
   * fabrication (`reference-de-commande-du-client.md`, § 4).
   */
  readonly externalOrderNumber: string | null;
  /**
   * La récupération de contenant de l'adresse livrée ; `null` en retrait,
   * sans contenant, ou commande figée avant la colonne.
   */
  readonly crate: SheetCrate | null;
  /**
   * Le téléphone à appeler pour cette commande : celui du contact convenu,
   * sinon celui de l'acheteur particulier, sinon celui du détenteur du
   * compte ; `""` quand personne n'en a, ou commande figée avant la colonne.
   */
  readonly customerPhone: string;
  /**
   * Le règlement tel que le comptoir le lit ; `null` quand le commerce n'a
   * rien à dire (commande offerte, interne, à total nul) ou commande figée
   * avant la colonne — jamais deviné.
   */
  readonly settlement: SheetSettlement | null;
  /**
   * La note de l'adresse livrée, figée sur la commande à sa passation
   * (« sonner au 2 ») ; `""` sans consignes, commande passée avant qu'on la
   * fige, ou commande figée au fournil avant la colonne. Toujours imprimée
   * quand elle existe.
   */
  readonly addressNote: string;
  /**
   * La procédure de livraison de l'adresse, figée au même instant, dans
   * l'ordre des étapes — le texte seulement. Vide dans les mêmes cas que
   * {@link addressNote}. Imprimée au dossier si son réglage le demande.
   */
  readonly procedure: readonly SheetProcedureStep[];
}

/** Une étape de la procédure de livraison, telle que la commande l'a figée. */
export interface SheetProcedureStep {
  readonly title: string;
  readonly body: string;
}

/**
 * Une commande d'une journée, vue de la production.
 *
 * C'est un **snapshot**, pas une `OrderView` : le contexte du commerce en porte
 * trente champs dont le fournil n'a que faire, et les lui donner ferait
 * dépendre ses écrans de la forme des tables de commerce — exactement ce que ce
 * chantier existe pour défaire.
 *
 * `orderId` est un **identifiant opaque**. La production ne joint rien : elle le
 * garde pour pouvoir en reparler, jamais pour aller lire à côté.
 */
export interface ProducibleOrder {
  readonly orderId: string;
  readonly reference: string;
  /** L'enseigne, ou la raison sociale : de quoi poser la feuille sur la bonne pile. */
  readonly customerLabel: string;
  readonly fulfillmentMethod: "pickup" | "delivery";
  /** Le lieu nommé — point de retrait, ou adresse livrée, déjà résolu. */
  readonly destination: string;
  /**
   * **L'échéance**, `HH:mm` sur la journée : le début du créneau s'il y en a
   * un, sinon la fin de l'échéance — la règle du compte à rebours
   * (`deadline-thresholds.ts`, tranchée par Hugo le 2026-10-04). `null` =
   * aucune échéance convenue ; le colisage la place alors en dernier.
   *
   * Ajoutée pour le colisage (plan `colisage/colisage.md`, §13) :
   * la liste à coliser attribue ce qui sort du four par échéance croissante.
   */
  readonly dueAt: string | null;
  /**
   * **Qui commande** — pour le badge « Pro » / « Public » du colisage
   * (2026-10-06). À côté de `sheetDetails` et pas dedans : ce n'est pas le
   * papier du bon, c'est un fait que la liste à coliser transporte, et il ne
   * doit pas disparaître avec un bloc `sheetDetails` nul. `null` = commande
   * d'avant la distinction côté commerce (`orders.clientele` nul, jamais
   * rattrapé : « sans société » ne voulait pas dire « public »).
   */
  readonly clientele: Clientele | null;
  /**
   * **Le site qui remet** un retrait (lot S2, `documentation/sites/sites.md`
   * §7) — identifiant OPAQUE du commerce, recopié tel quel : le fournil ne lit
   * pas les sites, il garde de quoi en reparler. `null` : livraison, ou
   * commande passée avant que la commande ne porte son site (jamais
   * rattrapée).
   */
  readonly siteId: string | null;
  /**
   * **Reçue hors plan** : le staff l'a saisie après l'arrêt du jour, et seul
   * un retirage la fait entrer au plan. Le commerce le sait
   * (`Order.receiveOffPlan`, définitif) ; le fournil le recopie pour que les
   * versions du plan disent « hors plan, intégrée au retirage ». `null` = on
   * ne sait pas — jamais `false` par défaut : un `false` affirmerait une
   * commande reçue dans le plan.
   */
  readonly offPlan: boolean | null;
  readonly lines: readonly ProducibleLine[];
  /**
   * Le reste du bon (E1b). Toujours rempli par le commerce ; `null` ne se
   * rencontre que sur une commande figée avant le lot, relue de la base.
   */
  readonly sheetDetails: OrderSheetDetails | null;
}

/**
 * **La seule fenêtre de la production sur une commande.**
 *
 * ⚠️ **Il vit dans `channels/commerce/`, et l'emplacement EST la frontière.**
 * C'est le même motif que `pim/channels/b2b-platform/` : ce dossier est la porte
 * que la production publie POUR le commerce, et tout ce qu'on y trouve est fait
 * pour être consommé de l'extérieur. Le reste de `production/` est son intérieur
 * — ses tables, son agrégat, ses règles.
 *
 * `lint:context-boundaries` le tient : `b2b → production` n'est autorisé QUE par
 * ce chemin. Une frontière qui est un dossier se voit en ouvrant `src/` ; un
 * suffixe `.port.ts` se discute.
 *
 * Port de LECTURE, implémenté par le commerce et relié dans `appBootstrap` : le
 * fournil ne connaît ni `PrismaService`, ni les tables `orders`. Il demande « ce
 * qu'il y a à produire ce jour-là » et reçoit des faits.
 *
 * ⚠️ Ce port ne rend **que ce qui est producible** — ni les annulées, ni les
 * brouillons. La règle appartient au commerce, qui seul sait ce que ses statuts
 * veulent dire ; la production n'a pas à connaître son énuméré.
 */
export abstract class DayOrdersReader {
  abstract producibleFor(day: ServiceDay): Promise<readonly ProducibleOrder[]>;
}
