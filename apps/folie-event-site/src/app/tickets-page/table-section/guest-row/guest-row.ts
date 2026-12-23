import { DOCUMENT } from '@angular/common';
import {
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { FolieEventTableGuestView } from '@lfd/folie-event-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
} from 'fold-ng';

import { Gesture } from '../../../shared/gesture';
import { ShareText } from '../../../shared/share-text/share-text';
import { TableApi } from '../../../shared/table/table-api';

/** Dire un premier nom, corriger une faute, ou donner la place à quelqu'un d'autre. */
type Naming = 'first' | 'correction' | 'someone-else';

/** Un nom comme l'API le range : deux espaces n'en font pas un autre. */
const tidy = (name: string): string => name.trim().replace(/\s+/gu, ' ');

/**
 * **Qui vient avec ce billet**, puis son lien personnel. Dans cet ordre : changer
 * de personne tue le lien déjà envoyé.
 */
@Component({
  selector: 'app-guest-row',
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    ShareText,
  ],
  templateUrl: './guest-row.html',
  styleUrl: './guest-row.scss',
})
export class GuestRow {
  private readonly api = inject(TableApi);
  private readonly origin = inject(DOCUMENT).location.origin;
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly naming = new Gesture();
  protected readonly linking = new Gesture();

  readonly token = input.required<string>();
  readonly guest = input.required<FolieEventTableGuestView>();
  /** « Billet ABCD-1234 · Dîner ». */
  readonly ticketLabel = input.required<string>();
  readonly evening = input.required<string>();
  /** Faux : la date limite est passée, ou ce billet est déjà entré. */
  readonly open = input.required<boolean>();
  readonly servesMeal = input.required<boolean>();
  readonly answersOpen = input.required<boolean>();
  readonly changed = output();

  protected readonly mode = signal<Naming | null>(null);
  protected readonly name = signal('');
  protected readonly email = signal('');
  /** Le jeton du lien qu'on vient de créer ; il ne se relit pas. */
  private readonly link = signal<string | null>(null);

  /** Le même nom sans rien d'autre se lit comme la même personne : sa réponse resterait. */
  protected readonly sameName = computed(
    () => this.mode() === 'someone-else' && tidy(this.name()) === this.guest().name,
  );
  protected readonly ready = computed(
    () =>
      tidy(this.name()) !== '' &&
      (this.email().trim() === '' || this.email().includes('@')) &&
      !this.sameName(),
  );
  protected readonly message = computed(() => {
    const link = this.link();
    return link === null
      ? null
      : `Voici votre page personnelle pour ${this.evening()}. Elle est à vous seul, ne la ` +
          `partagez pas : ${this.origin}/convive#${link}`;
  });

  protected start(mode: Naming): void {
    this.name.set(mode === 'correction' ? (this.guest().name ?? '') : '');
    this.email.set('');
    this.mode.set(mode);
  }

  protected close(): void {
    this.mode.set(null);
    this.heading().nativeElement.focus();
  }

  protected async save(mode: Naming): Promise<void> {
    if (!this.ready()) {
      return;
    }
    const email = this.email().trim();
    const saved = await this.naming.run(() =>
      this.api.nameGuest(this.token(), this.guest().ticketId, {
        name: tidy(this.name()),
        email: email === '' ? null : email,
        samePerson: mode === 'correction',
      }),
    );
    if (saved) {
      if (mode !== 'correction') {
        this.link.set(null);
      }
      this.close();
      this.changed.emit();
    }
  }

  protected async createLink(): Promise<void> {
    await this.linking.run(async () => {
      const { token } = await this.api.renewGuestLink(this.token(), this.guest().ticketId);
      this.link.set(token);
    });
  }
}
