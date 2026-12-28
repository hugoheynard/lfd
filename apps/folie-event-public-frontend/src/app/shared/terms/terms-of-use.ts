import { httpResource } from '@angular/common/http';
import { computed, inject, Injectable, linkedSignal, signal } from '@angular/core';
import type { FolieEventLegalVersionView } from '@lfd/folie-event-contracts';

import { PUBLIC_API } from '../public-api';

const NOT_FOUND = 404;

/**
 * **Les conditions d'utilisation en vigueur**, lues une fois pour toute la page, et seulement
 * quand un écran montre la case. Jamais publiées : il n'y a rien à cocher.
 */
@Injectable({ providedIn: 'root' })
export class TermsOfUse {
  private readonly needed = signal(false);
  private readonly text = httpResource<FolieEventLegalVersionView>(() =>
    this.needed() ? `${PUBLIC_API}/legal/site/terms_of_use` : undefined,
  );

  /** `null` : rien de publié, ou pas encore lu ({@link known} fait la différence). */
  readonly versionId = computed(() => (this.text.hasValue() ? this.text.value().versionId : null));
  readonly known = computed(
    () => this.text.hasValue() || (this.failed() && this.text.statusCode() === NOT_FOUND),
  );
  readonly unreadable = computed(() => this.failed() && !this.known());
  private readonly failed = computed(() => this.text.status() === 'error');

  need(): void {
    this.needed.set(true);
  }

  reload(): void {
    this.text.reload();
  }
}

/** La case d'un écran. Une version plus récente la décoche : c'est elle qu'il faut lire. */
export class TermsOfUseTick {
  private readonly terms = inject(TermsOfUse);
  readonly ticked = linkedSignal({ source: this.terms.versionId, computation: () => false });
  readonly versionId = this.terms.versionId;
  readonly ready = computed(
    () => this.terms.known() && (this.versionId() === null || this.ticked()),
  );
}
