import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, input, output } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import { Gesture } from '../../../shared/gesture';
import { ShareText } from '../../../shared/share-text/share-text';
import { spellCode } from '../../../shared/table/invited-code';
import { TableApi } from '../../../shared/table/table-api';

/**
 * **Inviter des amis à sa table** : un code, créé quand on le demande. Le message
 * porte le code et l'adresse de l'invitation, jamais le lien des billets.
 */
@Component({
  selector: 'app-invite-friends',
  imports: [FoldButtonComponent, FoldCalloutComponent, ShareText],
  templateUrl: './invite-friends.html',
  styleUrl: './invite-friends.scss',
})
export class InviteFriends {
  private readonly api = inject(TableApi);
  private readonly origin = inject(DOCUMENT).location.origin;
  protected readonly gesture = new Gesture();

  readonly token = input.required<string>();
  /** `null` : jamais demandé. */
  readonly code = input.required<string | null>();
  /** « La Soirée, samedi 23 janvier 2027 à 21:00 ». */
  readonly evening = input.required<string>();
  readonly open = input.required<boolean>();
  readonly changed = output();

  protected readonly spelled = computed(() => {
    const code = this.code();
    return code === null ? null : spellCode(code);
  });
  protected readonly message = computed(
    () =>
      `Pour être à ma table : ${this.evening()}. Prenez votre billet, puis entrez le code ` +
      `${this.spelled() ?? ''} dans « Mes billets ». ${this.origin}/invitation#${this.code() ?? ''}`,
  );

  protected async create(): Promise<void> {
    if (await this.gesture.run(() => this.api.createCode(this.token()))) {
      this.changed.emit();
    }
  }
}
