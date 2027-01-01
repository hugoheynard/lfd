import {
  optionalText,
  sameText,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { posterColorOf } from "../../../shared/domain/poster-color.js";
import { programmeName } from "../../../shared/domain/programme-name.js";
import { assertSeenVersion, type ProgrammeStatus } from "../../../shared/domain/seen-version.js";
import { ArchivedThemeError } from "../errors/theme-errors.js";

export interface ThemeInput {
  readonly name: string;
  /** L'adresse de l'affiche à la médiathèque ; `null` : pas encore d'affiche. */
  readonly posterUrl: string | null;
  /** Absente : celle en place ; `null` l'efface. */
  readonly posterColor?: string | null | undefined;
  readonly text: LocalizedInput | null;
}

interface ThemeDetails {
  readonly name: string;
  readonly posterUrl: string | null;
  /** La couleur de l'affiche ; une soirée la suit tant qu'elle n'a pas la sienne. */
  readonly posterColor: string | null;
  readonly text: LocalizedText | null;
}

export interface ThemeSnapshot extends ThemeDetails {
  readonly id: string;
  readonly legalEntityId: string;
  readonly status: ProgrammeStatus;
  readonly version: number;
}

type Change<T> = { readonly from: T; readonly to: T };
export interface ThemeChanges {
  readonly name?: Change<string>;
  readonly posterUrl?: Change<string | null>;
  readonly posterColor?: Change<string | null>;
  readonly text?: Change<LocalizedText | null>;
}

function checked(input: ThemeInput, heldColor: string | null = null): ThemeDetails {
  const poster = input.posterUrl?.trim() ?? "";
  return {
    name: programmeName(input.name),
    posterUrl: poster === "" ? null : poster,
    posterColor: posterColorOf(input.posterColor, heldColor),
    text: optionalText("texte du thème", input.text),
  };
}

/**
 * **Un thème** — le nom, l'affiche et le texte qu'une soirée recopie. D'une
 * seule société et pour toujours. Le modifier ne change ni l'affiche ni le texte
 * d'un événement déjà créé : il en garde sa copie. **Sa couleur, elle, se lit en
 * direct** : elle habille, elle ne dit rien que le public aurait déjà lu.
 */
export class Theme {
  private constructor(
    readonly id: string,
    readonly legalEntityId: string,
    private details: ThemeDetails,
    private currentStatus: ProgrammeStatus,
    private currentVersion: number,
  ) {}

  static declare(
    identity: { readonly id: string; readonly legalEntityId: string },
    input: ThemeInput,
  ): Theme {
    return new Theme(identity.id, identity.legalEntityId, checked(input), "active", 1);
  }

  static rehydrate(row: ThemeSnapshot): Theme {
    const { name, posterUrl, posterColor, text } = row;
    const details = { name, posterUrl, posterColor, text };
    return new Theme(row.id, row.legalEntityId, details, row.status, row.version);
  }

  get name(): string {
    return this.details.name;
  }

  get posterUrl(): string | null {
    return this.details.posterUrl;
  }

  /** Corrige la fiche. `null` : elle disait déjà cela. */
  correct(input: ThemeInput, seenVersion: number): ThemeChanges | null {
    const next = checked(input, this.details.posterColor);
    const changes = changesBetween(this.details, next);
    if (Object.keys(changes).length === 0) {
      return null;
    }
    assertSeenVersion(this.currentVersion, seenVersion, this.name);
    if (this.currentStatus === "archived") {
      throw new ArchivedThemeError(this.name);
    }
    this.details = next;
    this.currentVersion += 1;
    return changes;
  }

  /** `false` : déjà archivé. */
  archive(seenVersion: number): boolean {
    return this.moveTo("archived", seenVersion);
  }

  /** `false` : déjà en service. */
  restoreToService(seenVersion: number): boolean {
    return this.moveTo("active", seenVersion);
  }

  /**
   * Suit une image remplacée à la médiathèque, archivé compris. La version
   * avance : un écran ouvert sur l'ancienne affiche ne la remettra pas.
   */
  repointPoster(from: string, to: string): boolean {
    if (this.details.posterUrl !== from) {
      return false;
    }
    this.details = { ...this.details, posterUrl: to };
    this.currentVersion += 1;
    return true;
  }

  /** Le même contenu, pour une autre société : un thème neuf, sans lien avec celui-ci. */
  copyFor(identity: { readonly id: string; readonly legalEntityId: string }): Theme {
    return new Theme(identity.id, identity.legalEntityId, this.details, "active", 1);
  }

  toPersistence(): ThemeSnapshot {
    return {
      id: this.id,
      legalEntityId: this.legalEntityId,
      ...this.details,
      status: this.currentStatus,
      version: this.currentVersion,
    };
  }

  private moveTo(status: ProgrammeStatus, seenVersion: number): boolean {
    if (this.currentStatus === status) {
      return false;
    }
    assertSeenVersion(this.currentVersion, seenVersion, this.name);
    this.currentStatus = status;
    this.currentVersion += 1;
    return true;
  }
}

function changesBetween(from: ThemeDetails, to: ThemeDetails): ThemeChanges {
  return {
    ...(from.name === to.name ? {} : { name: { from: from.name, to: to.name } }),
    ...(from.posterUrl === to.posterUrl
      ? {}
      : { posterUrl: { from: from.posterUrl, to: to.posterUrl } }),
    ...(from.posterColor === to.posterColor
      ? {}
      : { posterColor: { from: from.posterColor, to: to.posterColor } }),
    ...(sameText(from.text, to.text) ? {} : { text: { from: from.text, to: to.text } }),
  };
}
