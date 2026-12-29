import {
  ActivityAccountAlreadyDatedError,
  ActivityAccountBackdatedError,
  ActivityWithoutAccountsError,
  InvalidManualInvoicingReferenceError,
} from "../errors/manual-invoicing-reference-errors.js";
import { assertCalendarDay } from "../value-objects/calendar-day.js";
import { ProductAccount } from "../value-objects/product-account.js";
import { VatRatePercent } from "../value-objects/vat-rate-percent.js";

/**
 * L'activité semée par la migration `20261212090000` : celle de toutes les
 * factures de bons, et de toute pièce absente de `manual_invoice`
 * (`plan-facture-libre.md`, § 2.8). Une VALEUR écrite : elle ne se renomme
 * que par migration.
 */
export const BTOB_SALES_ACTIVITY_ID = "btob-sales-pf";

/**
 * L'activité semée par la migration `20261228120000` : celle des ventes aux
 * particuliers dans l'export comptable. Une VALEUR écrite, comme la précédente.
 */
export const BTOC_SALES_ACTIVITY_ID = "btoc-sales-pf";

/**
 * L'activité semée par la migration `20270104180000` : celle d'une pièce libre
 * saisie sans activité (décidé par Hugo le 2026-12-29). Elle n'a pas de
 * compte : l'export retient ses pièces au lieu de leur en deviner un.
 */
export const UNCLASSIFIED_ACTIVITY_ID = "unclassified";

/**
 * L'activité semée par la migration `20270104190000` : celle d'une pièce libre
 * tenue, par choix, hors de l'export comptable et des circuits de prélèvement
 * (décidé par Hugo le 2026-12-29). L'export l'écarte avant tout tri.
 */
export const OUTSIDE_LEDGER_ACTIVITY_ID = "outside-ledger";

/** Une pièce sans activité comptable vend des articles de n'importe laquelle. */
export function isLedgerActivity(activityId: string): boolean {
  return activityId !== UNCLASSIFIED_ACTIVITY_ID && activityId !== OUTSIDE_LEDGER_ACTIVITY_ID;
}

/** Le compte de produit d'un taux, en vigueur à partir d'un jour. */
export interface DatedProductAccount {
  readonly ratePercent: number;
  /** `AAAA-MM-JJ`. */
  readonly effectiveFrom: string;
  readonly account: string;
}

/** Ce que l'activité fige, et que le dépôt relit. */
export interface AccountingActivityState {
  readonly id: string;
  readonly name: string;
  readonly accounts: readonly DatedProductAccount[];
}

/**
 * **Une activité** : un découpage comptable des ventes de l'application, et
 * ses comptes de produit par taux (`plan-facture-libre.md`, § 2.8). La TVA
 * collectée et le journal restent ceux de la société émettrice.
 *
 * Les comptes sont DATÉS et ne se modifient pas : changer de compte ajoute
 * une version, et une pièce prend la version en vigueur au jour de son
 * émission — un mois réexporté reste identique. Le déclencheur
 * `accounting_activity_accounts_immutable` le tient en base ; l'agrégat
 * n'offre donc qu'un geste, ajouter.
 */
export class AccountingActivity {
  private readonly additions: DatedProductAccount[] = [];

  private constructor(
    readonly id: string,
    readonly name: string,
    private readonly versions: DatedProductAccount[],
    readonly isNew: boolean,
  ) {}

  /** @throws {InvalidManualInvoicingReferenceError} identifiant ou nom vide. */
  static open(id: string, name: string): AccountingActivity {
    return new AccountingActivity(requireId(id), requireName(name), [], true);
  }

  /** Relit une activité persistée ; ses comptes revalident leur forme. */
  static restore(state: AccountingActivityState): AccountingActivity {
    const versions = state.accounts.map((version) => datedAccount(version));
    return new AccountingActivity(requireId(state.id), requireName(state.name), versions, false);
  }

  /**
   * Ajoute le compte d'un taux à partir d'un jour.
   *
   * @throws {InvalidManualInvoicingReferenceError} taux, compte ou jour mal formé.
   * @throws {ActivityAccountAlreadyDatedError} ce taux a déjà une version ce jour-là.
   */
  addAccount(version: DatedProductAccount): void {
    const added = datedAccount(version);
    const taken = this.versions.find(
      (existing) =>
        existing.ratePercent === added.ratePercent &&
        existing.effectiveFrom === added.effectiveFrom,
    );
    if (taken !== undefined) {
      throw new ActivityAccountAlreadyDatedError(
        this.name,
        added.ratePercent,
        added.effectiveFrom,
        taken.account,
      );
    }
    this.versions.push(added);
    this.additions.push(added);
  }

  /**
   * **Le geste de la comptabilité** : ajoute une version qui ne s'antidate
   * pas — en vigueur aujourd'hui au plus tôt, sinon un mois déjà exporté
   * changerait (décidé par Hugo le 2026-12-12). `today` est le jour de
   * Paris, lu par l'appelant sur l'horloge.
   *
   * Le PREMIER compte d'un taux peut remonter : sans lui, aucune pièce à ce
   * taux n'est partie, donc aucun mois ne change. C'est ce qui laisse ranger
   * une facture libre dont le cabinet donne le compte après coup.
   *
   * @throws {ActivityWithoutAccountsError} « À ranger » ou « Hors circuits ».
   * @throws {ActivityAccountBackdatedError} un taux qui a déjà un compte, avant aujourd'hui.
   * @throws {InvalidManualInvoicingReferenceError} taux, compte ou jour mal formé.
   * @throws {ActivityAccountAlreadyDatedError} ce taux a déjà une version ce jour-là.
   */
  scheduleAccount(version: DatedProductAccount, today: string): void {
    const effectiveFrom = assertCalendarDay("date d'effet du compte", version.effectiveFrom);
    if (!isLedgerActivity(this.id)) {
      throw new ActivityWithoutAccountsError(this.name);
    }
    const { value: rate } = VatRatePercent.of(version.ratePercent);
    const hasAccount = this.versions.some((existing) => existing.ratePercent === rate);
    if (effectiveFrom < today && hasAccount) {
      throw new ActivityAccountBackdatedError(this.name, effectiveFrom, today);
    }
    this.addAccount(version);
  }

  /**
   * Le compte de produit d'un taux au jour donné : la version la plus
   * récente qui n'est pas postérieure à ce jour ; `null` si aucune — l'export
   * refuse alors le mois, il ne prend jamais un compte par défaut.
   *
   * @throws {InvalidManualInvoicingReferenceError} taux ou jour mal formé.
   */
  accountFor(ratePercent: number, day: string): string | null {
    const rate = VatRatePercent.of(ratePercent).value;
    const onDay = assertCalendarDay("jour d'émission", day);
    const inForce = this.versions
      .filter((version) => version.ratePercent === rate && version.effectiveFrom <= onDay)
      .sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom));
    return inForce[0]?.account ?? null;
  }

  /** Toutes les versions, des plus anciennes aux plus récentes. */
  get accounts(): readonly DatedProductAccount[] {
    return [...this.versions].sort(
      (left, right) =>
        left.effectiveFrom.localeCompare(right.effectiveFrom) ||
        left.ratePercent - right.ratePercent,
    );
  }

  /** Les versions que ce chargement a ajoutées, et que le dépôt écrit. */
  get added(): readonly DatedProductAccount[] {
    return this.additions;
  }
}

function datedAccount(version: DatedProductAccount): DatedProductAccount {
  return {
    ratePercent: VatRatePercent.of(version.ratePercent).value,
    effectiveFrom: assertCalendarDay("date d'effet du compte", version.effectiveFrom),
    account: ProductAccount.of(version.account).value,
  };
}

function requireId(id: string): string {
  if (id.trim() === "") {
    throw new InvalidManualInvoicingReferenceError("activité", "identifiant vide.");
  }
  return id;
}

function requireName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === "") {
    throw new InvalidManualInvoicingReferenceError(
      "activité",
      "le nom est vide : nommer l'activité comme le cabinet la lit (par exemple « BTOB - ventes PF »).",
    );
  }
  return trimmed;
}
