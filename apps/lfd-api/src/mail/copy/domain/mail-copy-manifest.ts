import type { MailCopyLocale } from "./mail-copy-locale.js";
import type { MailLayoutDescription } from "./mail-section-layout.js";

/** Un texte d'un e-mail, tel que le code le déclare. */
export interface MailCopyManifestEntry {
  /** La clé du registre (`customer.order-placed`). */
  readonly mail: string;
  /** Le chemin du texte dans la section de l'e-mail (`subject`, `title.paid`). */
  readonly path: string;
  /** Le texte du code, dans chaque langue. */
  readonly defaults: Readonly<Record<MailCopyLocale, string>>;
  /** Les `{variables}` que le gabarit fournit à ce texte — les seules permises. */
  readonly allowed: readonly string[];
  /** Celles que le texte français par défaut porte — qu'aucun texte ne peut perdre. */
  readonly required: readonly string[];
}

/** Le moment d'un e-mail (C8) — la famille de son dictionnaire. */
export type MailFamily = "order" | "payment" | "billing" | "account" | "team";

/** À qui il s'adresse (C8) : lu du préfixe de sa clé au registre. */
export type MailAudience = "customer" | "team" | "agency";

/** Un e-mail du registre, tel que l'écran le range. */
export interface MailDescription {
  readonly mail: string;
  readonly family: MailFamily;
  /** Part-il dans la langue du destinataire, ou toujours en français ? */
  readonly followsLocale: boolean;
  /**
   * Hors de l'éditeur (la sonde de déploiement, Hugo le 2026-11-07) : ses
   * textes ne s'écrivent pas et ne comptent pas parmi les changements à publier.
   */
  readonly outOfEditor?: true;
  /**
   * Les seuls chemins que le staff peut réécrire (plan
   * `plan-editeur-par-blocs.md`, § 23). Absente : tous ses textes s'écrivent.
   * Hors de la liste, un chemin est un libellé système.
   */
  readonly editablePhrases?: readonly string[];
}

/**
 * `customer.*` et `folie-event.*` (le public d'un événement) au client,
 * `agency.*` à l'agence, le reste (`staff.*`, `ops.*`) à l'équipe.
 */
export function audienceOf(mail: string): MailAudience {
  if (mail.startsWith("customer.") || mail.startsWith("folie-event.")) {
    return "customer";
  }
  return mail.startsWith("agency.") ? "agency" : "team";
}

/**
 * **Les textes des e-mails que cette API a compilés** (plan
 * `plan-textes-des-e-mails.md`, E1 et E2) — la référence de toute validation.
 *
 * Un texte en base que le manifeste ne connaît pas est orphelin : montré,
 * jamais publié ni envoyé.
 */
export class MailCopyManifest {
  private readonly byId: ReadonlyMap<string, MailCopyManifestEntry>;
  private readonly layouts: ReadonlyMap<string, MailLayoutDescription>;

  private constructor(
    private readonly ordered: readonly MailCopyManifestEntry[],
    private readonly described: readonly MailDescription[],
    layouts: readonly MailLayoutDescription[],
  ) {
    this.byId = new Map(ordered.map((entry) => [idOf(entry.mail, entry.path), entry]));
    this.layouts = new Map(layouts.map((layout) => [layout.mail, layout]));
  }

  /**
   * `mails` : chaque e-mail du registre, dans l'ordre où l'écran les range.
   * `layouts` : leurs sections déclarées (E4) — un e-mail sans déclaration
   * n'a pas d'ordre réglable.
   */
  static of(
    entries: readonly MailCopyManifestEntry[],
    mails: readonly MailDescription[],
    layouts: readonly MailLayoutDescription[] = [],
  ): MailCopyManifest {
    return new MailCopyManifest(entries, mails, layouts);
  }

  /** Les sections déclarées d'un e-mail, ou `null` s'il n'en déclare pas. */
  layoutOf(mail: string): MailLayoutDescription | null {
    return this.layouts.get(mail) ?? null;
  }

  entry(mail: string, path: string): MailCopyManifestEntry | null {
    return this.byId.get(idOf(mail, path)) ?? null;
  }

  knows(mail: string, path: string): boolean {
    return this.byId.has(idOf(mail, path));
  }

  /** Les textes dans l'ordre du dictionnaire, e-mail par e-mail. */
  entries(): readonly MailCopyManifestEntry[] {
    return this.ordered;
  }

  /** Les e-mails du registre, dans l'ordre où l'écran les range. */
  mails(): readonly MailDescription[] {
    return this.described;
  }

  /** L'e-mail est-il au registre ? */
  hasMail(mail: string): boolean {
    return this.described.some((described) => described.mail === mail);
  }

  /** L'e-mail est-il au registre ET hors de l'éditeur ? Faux pour un e-mail inconnu. */
  isOutOfEditor(mail: string): boolean {
    return this.described.some(
      (described) => described.mail === mail && described.outOfEditor === true,
    );
  }

  /**
   * Le texte est-il un libellé système (§ 23) ? Vrai seulement quand l'e-mail
   * déclare ses phrases éditables et que ce chemin n'en est pas ; faux pour un
   * e-mail inconnu ou sans liste, et pour un texte que le dictionnaire ne
   * connaît pas — celui-là est un 404, pas un libellé système.
   */
  isSystemPhrase(mail: string, path: string): boolean {
    if (!this.knows(mail, path)) {
      return false;
    }
    const editable = this.described.find((described) => described.mail === mail)?.editablePhrases;
    return editable !== undefined && !editable.includes(path);
  }

  /** Les textes d'un e-mail, dans l'ordre du dictionnaire. */
  textsOf(mail: string): readonly MailCopyManifestEntry[] {
    return this.ordered.filter((entry) => entry.mail === mail);
  }
}

/** Un e-mail et un chemin, en une clé de table — le `|` n'apparaît dans aucun des deux. */
export function idOf(mail: string, path: string): string {
  return `${mail}|${path}`;
}
