import {
  ThirdPartyAppNameTakenError,
  ThirdPartyAppNotFoundError,
} from "../errors/third-party-app-errors.js";
import { ThirdPartyAppName } from "../value-objects/third-party-app-name.js";
import { ThirdPartyApp, type ThirdPartyAppState } from "./third-party-app.js";

/**
 * **La liste des applications tierces** — l'agrégat qui tient la règle
 * qu'aucune application ne tient seule : deux noms égaux sans casse ni
 * espaces ne s'y côtoient pas, archivées comprises
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`, § 8.2).
 * Sans elle, le rapport par application lirait « Uber Eats » et « uber eats »
 * sur deux lignes.
 *
 * La liste se charge entière (elle tient sur un écran) ; elle n'écrit que ce
 * qu'un geste a touché ({@link ThirdPartyAppList.touched}). L'index unique de
 * la base ferme la course de deux gestes simultanés.
 */
export class ThirdPartyAppList {
  private readonly touchedIds = new Set<string>();

  private constructor(private readonly apps: Map<string, ThirdPartyApp>) {}

  /** @throws {InvalidThirdPartyAppListNameError} un nom en base devenu invalide. */
  static rehydrate(states: readonly ThirdPartyAppState[]): ThirdPartyAppList {
    return new ThirdPartyAppList(
      new Map(states.map((state) => [state.id, ThirdPartyApp.restore(state)])),
    );
  }

  /**
   * Ajoute une application, proposée à la saisie.
   *
   * @throws {InvalidThirdPartyAppListNameError} @throws {ThirdPartyAppNameTakenError}
   */
  add(input: {
    readonly id: string;
    readonly name: string;
    readonly createdAt: Date;
    readonly createdByStaffId: string;
  }): ThirdPartyApp {
    const name = ThirdPartyAppName.of(input.name);
    this.ensureFree(name, null);
    const app = ThirdPartyApp.create({ ...input, name });
    this.apps.set(app.id, app);
    this.touchedIds.add(app.id);
    return app;
  }

  /**
   * Renomme une application proposée ; la changer de casse est permis.
   *
   * @throws {ThirdPartyAppNotFoundError} @throws {InvalidThirdPartyAppListNameError}
   * @throws {ThirdPartyAppNameTakenError} @throws {ThirdPartyAppArchivedError}
   */
  rename(id: string, rawName: string): void {
    const app = this.existing(id);
    const name = ThirdPartyAppName.of(rawName);
    this.ensureFree(name, id);
    app.rename(name);
    this.touchedIds.add(id);
  }

  /** @throws {ThirdPartyAppNotFoundError} @throws {ThirdPartyAppArchivedError} */
  archive(id: string, at: Date): void {
    this.existing(id).archive(at);
    this.touchedIds.add(id);
  }

  /** @throws {ThirdPartyAppNotFoundError} @throws {ThirdPartyAppNotArchivedError} */
  unarchive(id: string): void {
    this.existing(id).unarchive();
    this.touchedIds.add(id);
  }

  /** Les applications qu'un geste a créées ou modifiées : ce que le dépôt écrit. */
  touched(): readonly ThirdPartyApp[] {
    return [...this.touchedIds].flatMap((id) => {
      const app = this.apps.get(id);
      return app === undefined ? [] : [app];
    });
  }

  private existing(id: string): ThirdPartyApp {
    const app = this.apps.get(id);
    if (app === undefined) {
      throw new ThirdPartyAppNotFoundError(id);
    }
    return app;
  }

  private ensureFree(name: ThirdPartyAppName, exceptId: string | null): void {
    for (const app of this.apps.values()) {
      if (app.id !== exceptId && app.name.key === name.key) {
        throw new ThirdPartyAppNameTakenError(app.name.value, app.archived);
      }
    }
  }
}
