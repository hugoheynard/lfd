import type { LegalTextRef } from "../../channels/legal-text-ref.js";
import { canonical, type LegalContent } from "./legal-content.js";
import { LegalTextChangedError, NothingToPublishError } from "./legal-text-errors.js";

/** Une version publiée ne change plus jamais : des commandes la citent. */
export interface PublishedVersion {
  readonly id: string;
  /** 1, 2, 3… pour ce texte. */
  readonly number: number;
  readonly content: LegalContent;
  readonly publishedAt: Date;
  readonly publishedByStaffId: string;
}

export interface LegalTextSnapshot {
  readonly id: string;
  readonly ref: LegalTextRef;
  /** `null` : jamais écrit. */
  readonly draft: LegalContent | null;
  readonly current: PublishedVersion | null;
  /** 0 : jamais enregistré. */
  readonly version: number;
}

/**
 * **Un texte légal** : un brouillon qu'on corrige autant qu'on veut, et des versions
 * publiées qui ne changent plus. Seule la version publiée se lit en ligne et s'accepte ;
 * le brouillon n'est jamais montré au public.
 */
export class LegalText {
  private constructor(
    readonly id: string,
    readonly ref: LegalTextRef,
    private draft: LegalContent | null,
    private published: PublishedVersion | null,
    private currentVersion: number,
    /** Née de ce geste, à inscrire. */
    private born: PublishedVersion | null = null,
  ) {}

  static blank(id: string, ref: LegalTextRef): LegalText {
    return new LegalText(id, ref, null, null, 0);
  }

  static rehydrate({ id, ref, draft, current, version }: LegalTextSnapshot): LegalText {
    return new LegalText(id, ref, draft, current, version);
  }

  /** `false` : le brouillon disait déjà cela. */
  write(content: LegalContent, seenVersion: number): boolean {
    if (this.draft !== null && canonical(this.draft) === canonical(content)) {
      return false;
    }
    this.assertSeen(seenVersion);
    this.draft = content;
    this.currentVersion += 1;
    return true;
  }

  /**
   * Publie le brouillon enregistré, sous un numéro neuf.
   *
   * @throws {NothingToPublishError} aucun article, ou rien de changé.
   */
  publish(
    seenVersion: number,
    by: { readonly id: string; readonly at: Date; readonly staffUserId: string },
  ): PublishedVersion {
    this.assertSeen(seenVersion);
    if (this.draft === null || this.draft.articles.length === 0) {
      throw new NothingToPublishError("empty");
    }
    if (this.published !== null && canonical(this.published.content) === canonical(this.draft)) {
      throw new NothingToPublishError("same");
    }
    const version: PublishedVersion = {
      id: by.id,
      number: (this.published?.number ?? 0) + 1,
      content: this.draft,
      publishedAt: by.at,
      publishedByStaffId: by.staffUserId,
    };
    this.published = version;
    this.born = version;
    this.currentVersion += 1;
    return version;
  }

  /** Le brouillon dit autre chose que ce qui est en ligne. */
  get hasUnpublishedChanges(): boolean {
    return (
      this.draft !== null &&
      (this.published === null || canonical(this.published.content) !== canonical(this.draft))
    );
  }

  toPersistence(): LegalTextSnapshot & { readonly born: PublishedVersion | null } {
    return {
      id: this.id,
      ref: this.ref,
      draft: this.draft,
      current: this.published,
      version: this.currentVersion,
      born: this.born,
    };
  }

  private assertSeen(seenVersion: number): void {
    if (this.currentVersion !== seenVersion) {
      throw new LegalTextChangedError();
    }
  }
}
