import {
  EmptyShortfallError,
  NoShortfallToDecideError,
  ShortfallSignalOutrunError,
} from "../errors/order-shortfall-errors.js";

/** Combien des pièces manquantes portent ce choix, par ses libellés figés. */
export interface MissingOption {
  readonly groupName: string;
  readonly choiceLabel: string;
  readonly quantity: number;
}

/** Une ligne de la commande au signalement : la quantité due et ce qui est au bac. */
export interface ShortfallQuantity {
  readonly sku: string;
  readonly due: number;
  readonly packed: number;
  /** Les options des pièces manquantes, dites par le coliseur ; absent : rien de dit. */
  readonly missingOptions?: readonly MissingOption[];
}

/** L'état tel que l'adaptateur l'écrit et le relit. */
export interface OrderShortfallSnapshot {
  readonly orderId: string;
  /**
   * Le rang de l'envoi signalé (plan E7 reliquat, lot LB, choix 15) : 1 = la
   * commande elle-même, au-delà un reliquat.
   */
  readonly rank: number;
  readonly reference: string;
  /** Le signalement en vigueur ; `null` = aucun, rien n'attend de décision. */
  readonly reportedAt: Date | null;
  /** Non nul exactement quand `reportedAt` l'est (CHECK en base). */
  readonly lines: readonly ShortfallQuantity[] | null;
  /** Le dernier effacement reçu. */
  readonly clearedAt: Date | null;
  /**
   * La décision qui a résolu le signal en vigueur (E6b) ; il reste posé, il
   * n'attend plus. Absent = aucune : un snapshot d'avant le champ.
   */
  readonly decidedAt?: Date | null;
}

/** Le signal en vigueur, tel que la décision le reprend. */
export interface PendingShortfall {
  readonly reportedAt: Date;
  readonly lines: readonly ShortfallQuantity[];
}

/**
 * **Le manque signalé sur un envoi** — « décision attendue » (lot E6a,
 * plan E6 (`documentation/commandes/bon-de-livraison.md`) § 3 ; par envoi
 * `(commande, rang)` depuis le plan E7 reliquat, lot LB, choix 15).
 *
 * Le snapshot de deux faits du colisage, `packing.shortfall_reported` et
 * `packing.shortfall_cleared`, livrés au moins une fois et dans un ordre que
 * personne ne garantit. L'invariant : **le fait le plus récent gagne**. Un
 * signalement ne remplace que s'il est postérieur au signalement en vigueur ET
 * au dernier effacement ; un effacement n'efface qu'un signalement antérieur.
 * Un fait rejoué ou en retard est donc sans effet, jamais une erreur — sous la
 * boîte d'envoi, une erreur finirait en message mort pour rien.
 *
 * Pas d'agrégat `Order` ici : la commande est un agrégat de PASSATION qui ne
 * se recharge pas (cf. `OrderCancellationRepository`) ; le manque ne touche ni
 * ses lignes, ni son statut, ni son argent.
 */
export class OrderShortfall {
  private constructor(
    readonly orderId: string,
    readonly rank: number,
    readonly reference: string,
    private reportedAtValue: Date | null,
    private linesValue: readonly ShortfallQuantity[] | null,
    private clearedAtValue: Date | null,
    private decidedAtValue: Date | null,
  ) {}

  static fromSnapshot(snapshot: OrderShortfallSnapshot): OrderShortfall {
    return new OrderShortfall(
      snapshot.orderId,
      snapshot.rank,
      snapshot.reference,
      snapshot.reportedAt,
      snapshot.lines,
      snapshot.clearedAt,
      snapshot.decidedAt ?? null,
    );
  }

  /** « Manque signalé — décision attendue ». */
  get awaitingDecision(): boolean {
    return this.reportedAtValue !== null && this.decidedAtValue === null;
  }

  /** Le signal décidé est définitif (Q-I4) : plus aucun fait du colisage ne le touche. */
  get decided(): boolean {
    return this.decidedAtValue !== null;
  }

  /** Le signal qui attend une décision, ou `null`. */
  get pending(): PendingShortfall | null {
    const { reportedAtValue: reportedAt, linesValue: lines } = this;
    if (this.decided || reportedAt === null || lines === null) {
      return null;
    }
    return { reportedAt, lines };
  }

  /**
   * **Le signal est résolu par une décision** (E6b, plan § 13) : il n'est pas
   * effacé — ses quantités sont celles qui partent —, il n'attend plus.
   *
   * @throws {NoShortfallToDecideError} aucun signal n'attend de décision.
   */
  decide(at: Date): void {
    if (!this.awaitingDecision) {
      throw new NoShortfallToDecideError(this.reference);
    }
    this.decidedAtValue = at;
  }

  /**
   * Pose le signalement, ou remplace le précédent.
   *
   * @returns `false` si le fait est plus ancien que l'état connu : rien n'est changé.
   * @throws {EmptyShortfallError} un signalement sans aucune ligne.
   */
  report(at: Date, lines: readonly ShortfallQuantity[]): boolean {
    return this.place(at, lines, false);
  }

  /** Pose le signal si `at` est postérieur à l'état connu (ou égal, avec `orEqual`). */
  private place(at: Date, lines: readonly ShortfallQuantity[], orEqual: boolean): boolean {
    if (lines.length === 0) {
      throw new EmptyShortfallError(this.reference);
    }
    // Une fiche autorisée ne se re-signale pas (packing) : un fait qui
    // arriverait quand même est sans effet, la décision est définitive.
    if (this.decided) {
      return false;
    }
    if (!isAfter(at, this.reportedAtValue, orEqual) || !isAfter(at, this.clearedAtValue, orEqual)) {
      return false;
    }
    this.reportedAtValue = at;
    this.linesValue = lines;
    return true;
  }

  /**
   * **Le signal posé par le commerce lui-même**, pour une décision prise
   * dans la même transaction — le départ incomplet au comptoir (plan
   * `documentation/commandes/reliquat/reliquat.md`, §2.2.2,
   * étape 4 — Hugo, 2026-11-03). Il remplace un signal du poste en vigueur
   * (« Il manque » pressé juste avant) : le bac vient d'être relu sous le
   * verrou de la fiche, c'est lui qui part.
   *
   * Là où un fait du colisage en retard est sans effet, ce signal-ci DOIT
   * prendre : la décision qui suit lirait sinon des quantités qui ne sont
   * pas celles du bac.
   *
   * Un fait du poste daté du **même instant** ne le fait pas refuser : il
   * n'est pas « plus récent » (§4.2), et le bac relu sous verrou l'a vu.
   * Régression du 2026-11-03 : à la milliseconde égale (horloge figée en
   * e2e, deux requêtes dans la même ms en vrai), la comparaison stricte
   * renvoyait `signal_outrun` selon que le fait du poste était déjà livré.
   *
   * Le comptoir ne dit rien des options : ce que le coliseur en avait dit
   * reste, sur une ligne dont les quantités n'ont pas bougé.
   *
   * @throws {EmptyShortfallError} @throws {ShortfallSignalOutrunError} un fait
   * plus récent est déjà connu, ou la décision est déjà prise.
   */
  reportForDecision(at: Date, lines: readonly ShortfallQuantity[]): void {
    if (
      !this.place(
        at,
        lines.map((line) => this.withSaidOptions(line)),
        true,
      )
    ) {
      throw new ShortfallSignalOutrunError(this.reference);
    }
  }

  private withSaidOptions(line: ShortfallQuantity): ShortfallQuantity {
    const known = this.linesValue?.find(
      (said) => said.sku === line.sku && said.due === line.due && said.packed === line.packed,
    );
    return line.missingOptions !== undefined || known?.missingOptions === undefined
      ? line
      : { ...line, missingOptions: known.missingOptions };
  }

  /**
   * Efface le signalement : le bac s'est fermé complet.
   *
   * L'instant est retenu même sans signalement en vigueur, pour qu'un
   * signalement plus ancien, livré après, ne ressuscite pas.
   *
   * @returns `false` si le fait est plus ancien que l'état connu.
   */
  clear(at: Date): boolean {
    if (this.decided) {
      return false;
    }
    if (!isAfter(at, this.clearedAtValue) || !isAfter(at, this.reportedAtValue, true)) {
      return false;
    }
    this.clearedAtValue = at;
    this.reportedAtValue = null;
    this.linesValue = null;
    return true;
  }

  toSnapshot(): OrderShortfallSnapshot {
    return {
      orderId: this.orderId,
      rank: this.rank,
      reference: this.reference,
      reportedAt: this.reportedAtValue,
      lines: this.linesValue,
      clearedAt: this.clearedAtValue,
      decidedAt: this.decidedAtValue,
    };
  }
}

/** `at` est-il postérieur à `known` (strictement, sauf `orEqual`) ? Rien de connu : oui. */
function isAfter(at: Date, known: Date | null, orEqual = false): boolean {
  if (known === null) {
    return true;
  }
  return orEqual ? at.getTime() >= known.getTime() : at.getTime() > known.getTime();
}
