import {
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "../../../../shared/domain/localized-text.js";
import type { ReferenceStatus } from "../../../../shared/domain/reference-status.js";
import {
  ColourNotActiveError,
  ColourNotArchivedError,
  ColourNotFoundError,
} from "../errors/colour-errors.js";
import { colourNameKey } from "../services/colour-name.js";
import { HexColour } from "../value-objects/hex-colour.js";

/** La couleur à plat : ce que l'adaptateur écrit, et ce dont il la reconstitue. */
export interface ColourSnapshot {
  readonly id: string;
  readonly name: LocalizedText;
  readonly hex: string;
  readonly status: ReferenceStatus;
}

/**
 * **Une couleur** du catalogue (`plan-catalogue.md`, § 5.2) : un nom
 * traduisible et sa pastille.
 *
 * L'unicité du nom ne se voit pas d'ici — un agrégat ne voit pas ses frères.
 * Le geste la vérifie par un port de lecture avant d'enregistrer
 * (`assertColourNameFree`), et la base la tient pour la course entre deux
 * saisies ; les deux comparent {@link Colour.nameKey}.
 */
export class Colour {
  private constructor(
    readonly id: string,
    private currentName: LocalizedText,
    private currentHex: HexColour,
    private currentStatus: ReferenceStatus,
  ) {}

  /**
   * @throws {InvalidLocalizedTextError} un nom sans français.
   * @throws {InvalidHexColourError} une pastille qui n'est pas un `#RRGGBB`.
   */
  static declare(input: {
    readonly id: string;
    readonly name: LocalizedInput;
    readonly hex: string;
  }): Colour {
    return new Colour(
      input.id,
      localizedText("nom de la couleur", input.name),
      HexColour.of(input.hex),
      "active",
    );
  }

  /** Relit une couleur rangée ; sa pastille revalide. */
  static rehydrate(snapshot: ColourSnapshot): Colour {
    return new Colour(snapshot.id, snapshot.name, HexColour.of(snapshot.hex), snapshot.status);
  }

  get name(): LocalizedText {
    return this.currentName;
  }

  get hex(): string {
    return this.currentHex.value;
  }

  get status(): ReferenceStatus {
    return this.currentStatus;
  }

  /**
   * La clé d'unicité du nom, ou `null` pour une couleur supprimée : son nom
   * redevient libre, puisqu'elle n'est plus sur aucun écran.
   */
  get nameKey(): string | null {
    return this.currentStatus === "deleted" ? null : colourNameKey(this.currentName);
  }

  /** @returns `false` si le nom est déjà celui-là. */
  rename(name: LocalizedInput): boolean {
    this.assertActive();
    const next = localizedText("nom de la couleur", name);
    if (sameLocalized(next, this.currentName)) {
      return false;
    }
    this.currentName = next;
    return true;
  }

  /** @returns `false` si la pastille est déjà celle-là. */
  changeHex(hex: string): boolean {
    this.assertActive();
    const next = HexColour.of(hex);
    if (next.equals(this.currentHex)) {
      return false;
    }
    this.currentHex = next;
    return true;
  }

  /** Plus proposée ; les déclinaisons existantes la gardent. @returns `false` si elle l'était déjà. */
  archive(): boolean {
    if (this.currentStatus === "archived") {
      return false;
    }
    this.assertActive();
    this.currentStatus = "archived";
    return true;
  }

  /** @returns `false` si elle est déjà en service. */
  restore(): boolean {
    if (this.currentStatus === "active") {
      return false;
    }
    this.assertArchived();
    this.currentStatus = "active";
    return true;
  }

  /** @throws {ColourNotArchivedError} une couleur en service : elle s'archive d'abord. */
  delete(): void {
    this.assertArchived();
    this.currentStatus = "deleted";
  }

  toPersistence(): ColourSnapshot {
    return {
      id: this.id,
      name: this.currentName,
      hex: this.currentHex.value,
      status: this.currentStatus,
    };
  }

  private assertActive(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "active") {
      throw new ColourNotActiveError(this.currentName.fr);
    }
  }

  private assertArchived(): void {
    this.assertNotDeleted();
    if (this.currentStatus !== "archived") {
      throw new ColourNotArchivedError(this.currentName.fr);
    }
  }

  private assertNotDeleted(): void {
    if (this.currentStatus === "deleted") {
      throw new ColourNotFoundError(this.id);
    }
  }
}
