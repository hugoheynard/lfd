/** L'état d'`entity_invoicing_settings`, tel qu'il vit en base. */
export interface EntityInvoicingSettingsSnapshot {
  readonly legalEntityId: string;
  /** `null` : l'émission automatique est éteinte ; une date : allumée depuis cet instant. */
  readonly autoInvoicingSince: Date | null;
  /** La version lue — le verrou optimiste, propre à la facturation. */
  readonly version: number;
  /** Vrai quand la ligne existe en base ; faux pour l'état d'une entité jamais basculée. */
  readonly stored: boolean;
}

/**
 * **Les réglages de la facturation d'une entité émettrice** — aujourd'hui,
 * l'émission automatique des factures à 23h55 la veille de chaque clôture.
 *
 * La règle qu'il garde : **l'instant d'allumage ne bouge pas tant que
 * l'automatisme reste allumé**. C'est lui qui borne ce que le passage tente —
 * une clôture n'est émise toute seule que si son émission tombe après lui —,
 * donc rallumer un réglage déjà allumé ne doit ni le reculer (ce qui ferait
 * partir des clôtures laissées au bouton) ni l'avancer (ce qui en retiendrait).
 */
export class EntityInvoicingSettings {
  private constructor(
    readonly legalEntityId: string,
    private autoInvoicingSinceValue: Date | null,
    private versionValue: number,
    private storedValue: boolean,
  ) {}

  /**
   * L'état d'une entité qui n'a jamais été basculée : éteinte. Le dépôt le
   * rend au lieu de `null` — basculer une entité jamais allumée n'est pas une
   * erreur, c'est le cas de toutes au premier jour.
   */
  static absent(legalEntityId: string): EntityInvoicingSettings {
    return new EntityInvoicingSettings(legalEntityId, null, 0, false);
  }

  /** Reconstruit depuis la ligne. */
  static reconstitute(
    snapshot: Omit<EntityInvoicingSettingsSnapshot, "stored">,
  ): EntityInvoicingSettings {
    return new EntityInvoicingSettings(
      snapshot.legalEntityId,
      snapshot.autoInvoicingSince,
      snapshot.version,
      true,
    );
  }

  /** L'instant d'allumage ; `null` quand l'émission automatique est éteinte. */
  get autoInvoicingSince(): Date | null {
    return this.autoInvoicingSinceValue;
  }

  get version(): number {
    return this.versionValue;
  }

  /**
   * Allume l'émission automatique à `now` — sans toucher à l'instant si elle
   * l'était déjà.
   *
   * @returns vrai si l'état a réellement changé.
   */
  enableAutoInvoicing(now: Date): boolean {
    if (this.autoInvoicingSinceValue !== null) {
      return false;
    }
    this.autoInvoicingSinceValue = now;
    return true;
  }

  /**
   * Éteint l'émission automatique : l'instant s'efface, et un rallumage en
   * posera un nouveau — les clôtures tombées entre-temps restent au bouton.
   *
   * @returns vrai si l'état a réellement changé.
   */
  disableAutoInvoicing(): boolean {
    if (this.autoInvoicingSinceValue === null) {
      return false;
    }
    this.autoInvoicingSinceValue = null;
    return true;
  }

  /** L'écriture a réussi sous la version suivante. Appelé par le dépôt seul. */
  persistedAsNextVersion(): void {
    this.versionValue += 1;
    this.storedValue = true;
  }

  /** L'état complet, à écrire tel quel. */
  toPersistence(): EntityInvoicingSettingsSnapshot {
    return {
      legalEntityId: this.legalEntityId,
      autoInvoicingSince: this.autoInvoicingSinceValue,
      version: this.versionValue,
      stored: this.storedValue,
    };
  }
}
