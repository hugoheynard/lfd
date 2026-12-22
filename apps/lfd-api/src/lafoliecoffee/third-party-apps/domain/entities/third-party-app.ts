import {
  ThirdPartyAppArchivedError,
  ThirdPartyAppNotArchivedError,
} from "../errors/third-party-app-errors.js";
import { ThirdPartyAppName } from "../value-objects/third-party-app-name.js";

/** L'état d'une application tierce, tel que la base le garde. */
export interface ThirdPartyAppState {
  readonly id: string;
  readonly name: string;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly createdByStaffId: string;
}

/**
 * **Une application tierce de la liste réglable** : un nom, et son
 * archivage. Elle ne s'efface jamais — une commande en garde l'id — et une
 * archivée ne se renomme pas : son nom est figé tant qu'elle n'est pas
 * proposée. L'unicité du nom n'est pas son affaire : elle se juge sur la
 * liste entière ({@link ThirdPartyAppList}).
 */
export class ThirdPartyApp {
  private constructor(
    readonly id: string,
    private currentName: ThirdPartyAppName,
    private currentArchivedAt: Date | null,
    readonly createdAt: Date,
    readonly createdByStaffId: string,
  ) {}

  /** Une application neuve, proposée à la saisie. */
  static create(input: {
    readonly id: string;
    readonly name: ThirdPartyAppName;
    readonly createdAt: Date;
    readonly createdByStaffId: string;
  }): ThirdPartyApp {
    return new ThirdPartyApp(input.id, input.name, null, input.createdAt, input.createdByStaffId);
  }

  /** @throws {InvalidThirdPartyAppListNameError} un nom en base devenu invalide. */
  static restore(state: ThirdPartyAppState): ThirdPartyApp {
    return new ThirdPartyApp(
      state.id,
      ThirdPartyAppName.of(state.name),
      state.archivedAt,
      state.createdAt,
      state.createdByStaffId,
    );
  }

  get name(): ThirdPartyAppName {
    return this.currentName;
  }

  get archived(): boolean {
    return this.currentArchivedAt !== null;
  }

  /** @throws {ThirdPartyAppArchivedError} */
  rename(name: ThirdPartyAppName): void {
    this.ensureProposed();
    this.currentName = name;
  }

  /** @throws {ThirdPartyAppArchivedError} déjà archivée. */
  archive(at: Date): void {
    this.ensureProposed();
    this.currentArchivedAt = at;
  }

  /** @throws {ThirdPartyAppNotArchivedError} */
  unarchive(): void {
    if (!this.archived) {
      throw new ThirdPartyAppNotArchivedError(this.currentName.value);
    }
    this.currentArchivedAt = null;
  }

  toState(): ThirdPartyAppState {
    return {
      id: this.id,
      name: this.currentName.value,
      archivedAt: this.currentArchivedAt,
      createdAt: this.createdAt,
      createdByStaffId: this.createdByStaffId,
    };
  }

  private ensureProposed(): void {
    if (this.archived) {
      throw new ThirdPartyAppArchivedError(this.currentName.value);
    }
  }
}
