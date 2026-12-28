import { InvalidLegalEntityError } from "../errors/accounting-errors.js";
import {
  BankCollectionLimits,
  type BankCollectionLimitsInput,
} from "../value-objects/bank-collection-limits.js";
import {
  assertCollectionAfterNotice,
  CollectionSchedule,
  type CollectionScheduleInput,
} from "../value-objects/collection-schedule.js";
import { procedureModeOf, type ProcedureMode } from "../value-objects/collection-procedure-mode.js";
import { ProcedureModeBlockedError } from "../errors/entity-settings-errors.js";
import { MandateDefaults, type MandatePaymentType } from "../value-objects/mandate-defaults.js";
import type { SepaScheme } from "../value-objects/sepa-scheme.js";

/**
 * Le délai EPC par défaut entre la pré-notification et le débit. Il se réduit
 * **par contrat** avec la banque, et c'est ce qui rend un cycle mensuel tenable.
 */
export const PRE_NOTIFICATION_DEFAULT_DAYS = 14;
/**
 * Trois jours au moins (Hugo, 2026-10-24) : en dessous, l'avis et le débit se
 * croisent presque, et le client n'a pas le temps de provisionner. Une entité
 * déjà réglée à 1 ou 2 jours se relit telle quelle — seul un nouvel
 * enregistrement est refusé.
 */
export const PRE_NOTIFICATION_MIN_DAYS = 3;
export const PRE_NOTIFICATION_MAX_DAYS = 60;

/** L'état d'`entity_collection_settings`, tel qu'il vit en base. */
export interface EntityCollectionSettingsSnapshot {
  readonly legalEntityId: string;
  readonly mandateContractDescription: string;
  readonly mandatePaymentType: MandatePaymentType;
  /** Le schéma des mandats frappés DÉSORMAIS — chaque mandat fige le sien. */
  readonly mandateScheme: SepaScheme;
  readonly preNotificationDays: number;
  readonly autoCollectionEnabled: boolean;
  readonly autoCollectionDelayHours: number;
  /** N — l'échéance en jours après la clôture ; `null` = le délai de pré-notification. */
  readonly collectionDaysAfterClosure: number | null;
  /** Le cut-off du portail bancaire ; les deux nuls = « à renseigner ». */
  readonly depositCutoffBusinessDays: number | null;
  readonly depositCutoffTime: string | null;
  /** `complete` ou `simplified` — tenu par un CHECK, relu par l'agrégat. */
  readonly procedureMode: string;
  /** La version lue — le verrou optimiste, propre au prélèvement. */
  readonly version: number;
}

/**
 * Les plafonds de la banque pour un schéma, tels qu'une ligne de
 * `legal_entity_bank_limits` les range — une autre table, écrite par schéma.
 */
export interface BankCollectionLimitsSnapshot extends BankCollectionLimitsInput {
  readonly scheme: SepaScheme;
}

/**
 * **Les réglages du prélèvement d'une entité émettrice** (`plan-legal-entities.md`,
 * § 2.3) : pré-notification, calendrier, automatisme, plafonds de la banque, ce
 * que les mandats disent du contrat.
 *
 * La règle qu'il garde, et qui lie deux réglages : **l'échéance N n'est jamais
 * plus courte que la pré-notification** — sans quoi le débiteur serait prélevé
 * avant le terme annoncé. Les deux vivent ici, donc la règle aussi.
 */
export class EntityCollectionSettings {
  private constructor(
    readonly legalEntityId: string,
    private preNotificationDaysValue: number,
    private mandateDefaultsValue: MandateDefaults,
    private mandateSchemeValue: SepaScheme,
    private autoCollectionEnabledValue: boolean,
    private collectionScheduleValue: CollectionSchedule,
    private readonly bankLimitsValue: Map<SepaScheme, BankCollectionLimits>,
    private procedureModeValue: ProcedureMode,
    private versionValue: number,
  ) {}

  /**
   * Les réglages d'une entité qu'on vient de déclarer : pré-notification à
   * 14 jours, mandats récurrents en interentreprises sans description,
   * prélèvement automatique coupé (délai 1 h), calendrier et plafonds vides.
   */
  static openFor(legalEntityId: string): EntityCollectionSettings {
    return new EntityCollectionSettings(
      legalEntityId,
      PRE_NOTIFICATION_DEFAULT_DAYS,
      MandateDefaults.initial(),
      // Interentreprises : le schéma du contrat signé avec la banque, et celui
      // de nos débiteurs, qui sont tous des professionnels.
      "B2B",
      false,
      CollectionSchedule.initial(),
      new Map(),
      "complete",
      0,
    );
  }

  /** Reconstruit depuis les lignes ; les value objects revalident. */
  static reconstitute(
    snapshot: EntityCollectionSettingsSnapshot,
    bankLimits: readonly BankCollectionLimitsSnapshot[] = [],
  ): EntityCollectionSettings {
    return new EntityCollectionSettings(
      snapshot.legalEntityId,
      snapshot.preNotificationDays,
      MandateDefaults.create(snapshot.mandateContractDescription, snapshot.mandatePaymentType),
      snapshot.mandateScheme,
      snapshot.autoCollectionEnabled,
      CollectionSchedule.create({
        delayHours: snapshot.autoCollectionDelayHours,
        daysAfterClosure: snapshot.collectionDaysAfterClosure,
        depositCutoff:
          snapshot.depositCutoffBusinessDays === null || snapshot.depositCutoffTime === null
            ? null
            : {
                businessDaysBefore: snapshot.depositCutoffBusinessDays,
                time: snapshot.depositCutoffTime,
              },
      }),
      new Map(bankLimits.map((row) => [row.scheme, BankCollectionLimits.create(row)])),
      procedureModeOf(snapshot.procedureMode),
      snapshot.version,
    );
  }

  get preNotificationDays(): number {
    return this.preNotificationDaysValue;
  }

  get mandateDefaults(): MandateDefaults {
    return this.mandateDefaultsValue;
  }

  get mandateScheme(): SepaScheme {
    return this.mandateSchemeValue;
  }

  get autoCollectionEnabled(): boolean {
    return this.autoCollectionEnabledValue;
  }

  get procedureMode(): ProcedureMode {
    return this.procedureModeValue;
  }

  get collectionSchedule(): CollectionSchedule {
    return this.collectionScheduleValue;
  }

  get version(): number {
    return this.versionValue;
  }

  /** L'écriture a réussi sous la version suivante. Appelé par le dépôt seul. */
  persistedAsNextVersion(): void {
    this.versionValue += 1;
  }

  /**
   * Le délai annoncé au débiteur entre la notification et le débit — négocié
   * avec la banque, donc une saisie.
   *
   * @returns `false` quand le délai est déjà celui-là.
   * @throws {InvalidLegalEntityError} hors de 3 à 60 jours, ou non entier.
   * @throws {CollectionBeforeNoticeError} il dépasserait l'échéance N déjà réglée.
   */
  setPreNotificationDays(days: number): boolean {
    if (
      !Number.isInteger(days) ||
      days < PRE_NOTIFICATION_MIN_DAYS ||
      days > PRE_NOTIFICATION_MAX_DAYS
    ) {
      throw new InvalidLegalEntityError(
        "Délai de pré-notification",
        `au moins ${PRE_NOTIFICATION_MIN_DAYS} jours (le client doit avoir le temps de lire l'avis ` +
          `et de provisionner son compte) et au plus ${PRE_NOTIFICATION_MAX_DAYS} jours, en nombre ` +
          `entier — saisissez un délai dans ces bornes`,
      );
    }
    assertCollectionAfterNotice(this.collectionScheduleValue.daysAfterClosure, days);
    if (days === this.preNotificationDaysValue) {
      return false;
    }
    this.preNotificationDaysValue = days;
    return true;
  }

  /**
   * Règle le calendrier : délai de constitution, échéance N, date limite de dépôt.
   *
   * @returns vrai si quelque chose a changé.
   * @throws {InvalidCollectionScheduleError} une valeur hors de ses bornes.
   * @throws {CollectionBeforeNoticeError} N est plus court que la pré-notification.
   */
  setCollectionSchedule(input: CollectionScheduleInput): boolean {
    const schedule = CollectionSchedule.create(input);
    assertCollectionAfterNotice(schedule.daysAfterClosure, this.preNotificationDaysValue);
    if (schedule.equals(this.collectionScheduleValue)) {
      return false;
    }
    this.collectionScheduleValue = schedule;
    return true;
  }

  /**
   * Active ou désactive la constitution automatique : elle ne prélève rien de
   * plus que le bouton, elle le presse à l'heure dite.
   *
   * @returns vrai si l'état a réellement changé.
   */
  setAutoCollection(enabled: boolean): boolean {
    if (enabled === this.autoCollectionEnabledValue) {
      return false;
    }
    this.autoCollectionEnabledValue = enabled;
    return true;
  }

  /**
   * Choisit la procédure, complète ou simplifiée.
   *
   * Un fichier téléchargé et pas marqué envoyé a pu partir : le changement de
   * page ferait perdre de vue qu'il attend une réponse, et refaire son lot
   * prélèverait deux fois. On le termine d'abord.
   *
   * @param downloadedNotSent les lots téléchargés et pas marqués envoyés, nommés.
   * @returns vrai si la procédure a changé.
   * @throws {ProcedureModeBlockedError} l'un d'eux attend encore.
   */
  chooseProcedure(mode: ProcedureMode, downloadedNotSent: readonly string[]): boolean {
    if (mode === this.procedureModeValue) {
      return false;
    }
    if (downloadedNotSent.length > 0) {
      throw new ProcedureModeBlockedError(downloadedNotSent);
    }
    this.procedureModeValue = mode;
    return true;
  }

  /** Les plafonds de la banque pour ce schéma — vides tant que rien n'est saisi. */
  bankCollectionLimits(scheme: SepaScheme): BankCollectionLimits {
    return this.bankLimitsValue.get(scheme) ?? BankCollectionLimits.empty();
  }

  /**
   * Règle les plafonds de la convention d'émission pour un schéma. Seule la
   * forme des montants est refusée ; aucun plafond ne bloque un dépôt (Q1 du
   * 2026-10-24), ils n'avertissent qu'à la lecture.
   *
   * @returns vrai si quelque chose a changé.
   * @throws {InvalidBankCollectionLimitError} un montant non entier ou ≤ 0.
   */
  setBankCollectionLimits(scheme: SepaScheme, input: BankCollectionLimitsInput): boolean {
    const limits = BankCollectionLimits.create(input);
    if (limits.equals(this.bankCollectionLimits(scheme))) {
      return false;
    }
    this.bankLimitsValue.set(scheme, limits);
    return true;
  }

  /**
   * Ce que les mandats diront du contrat — zones 20 et 12. Pas de gel après
   * le premier mandat : une description n'est qu'indicative, et un mandat
   * signé garde la sienne, imprimée sur son papier.
   */
  setMandateDefaults(defaults: MandateDefaults): void {
    this.mandateDefaultsValue = defaults;
  }

  /**
   * Change le schéma des mandats à venir — CORE ou interentreprises. Hors de
   * `MandateDefaults` : la commande des réglages reconstruit cette valeur
   * entière, et un schéma rangé dedans retomberait à son défaut. Les
   * brouillons rendus caducs sont le travail de l'appelant.
   *
   * @returns vrai si le schéma a réellement changé.
   */
  changeMandateScheme(scheme: SepaScheme): boolean {
    if (scheme === this.mandateSchemeValue) {
      return false;
    }
    this.mandateSchemeValue = scheme;
    return true;
  }

  /** L'état complet, à écrire tel quel. */
  toPersistence(): EntityCollectionSettingsSnapshot {
    const schedule = this.collectionScheduleValue;
    return {
      legalEntityId: this.legalEntityId,
      mandateContractDescription: this.mandateDefaultsValue.contractDescription,
      mandatePaymentType: this.mandateDefaultsValue.paymentType,
      mandateScheme: this.mandateSchemeValue,
      preNotificationDays: this.preNotificationDaysValue,
      autoCollectionEnabled: this.autoCollectionEnabledValue,
      autoCollectionDelayHours: schedule.delayHours,
      collectionDaysAfterClosure: schedule.daysAfterClosure,
      depositCutoffBusinessDays: schedule.depositCutoff?.businessDaysBefore ?? null,
      depositCutoffTime: schedule.depositCutoff?.time ?? null,
      procedureMode: this.procedureModeValue,
      version: this.versionValue,
    };
  }

  /** Les plafonds à écrire, un par schéma connu — vides compris. */
  bankLimitsToPersistence(): readonly BankCollectionLimitsSnapshot[] {
    return [...this.bankLimitsValue].map(([scheme, limits]) => ({
      scheme,
      perDebitCents: limits.perDebitCents,
      perRemittanceCents: limits.perRemittanceCents,
      monthlyCents: limits.monthlyCents,
    }));
  }
}
