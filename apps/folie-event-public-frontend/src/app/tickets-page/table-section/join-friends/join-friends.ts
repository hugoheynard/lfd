import { Component, computed, inject, input, output, signal } from '@angular/core';
import type {
  FolieEventPartyJoinedView,
  FolieEventPartyRequestState,
} from '@lfd/folie-event-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { Gesture } from '../../../shared/gesture';
import { InvitedCode, spellCode } from '../../../shared/table/invited-code';
import { TableApi } from '../../../shared/table/table-api';

const PENDING = 'Votre demande est envoyée à l’équipe : c’est elle qui décide.';

/**
 * **Rejoindre des amis** par leur code. Le code d'une invitation préremplit le
 * champ, et ne part que si la personne le confirme.
 */
@Component({
  selector: 'app-join-friends',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent],
  templateUrl: './join-friends.html',
  styleUrl: './join-friends.scss',
})
export class JoinFriends {
  private readonly api = inject(TableApi);
  private readonly invited = inject(InvitedCode);
  protected readonly gesture = new Gesture();

  readonly token = input.required<string>();
  readonly open = input.required<boolean>();
  readonly partySize = input.required<number | null>();
  readonly request = input.required<FolieEventPartyRequestState>();
  readonly changed = output();

  private readonly proposed = this.invited.read();
  protected readonly code = signal(this.proposed === null ? '' : spellCode(this.proposed));
  protected readonly joined = signal<FolieEventPartyJoinedView | null>(null);
  protected readonly ready = computed(() => this.code().trim() !== '');

  /** La réponse au code entré, sinon où l'on en est. */
  protected readonly status = computed(() => {
    const joined = this.joined();
    if (joined !== null) {
      return answerTo(joined);
    }
    if (this.request() === 'pending') {
      return PENDING;
    }
    if (this.request() === 'declined') {
      return 'L’équipe n’a pas pu vous réunir.';
    }
    const size = this.partySize();
    return size === null ? null : `Vous êtes une tablée de ${size}.`;
  });

  protected async join(): Promise<void> {
    if (!this.ready()) {
      return;
    }
    this.joined.set(null);
    const code = this.code().trim();
    const done = await this.gesture.run(async () => {
      this.joined.set(await this.api.join(this.token(), { code }));
    });
    if (done) {
      this.code.set('');
      this.invited.forget();
      this.changed.emit();
    }
  }
}

function answerTo({ outcome, partySize }: FolieEventPartyJoinedView): string {
  if (outcome === 'pending') {
    return PENDING;
  }
  // Réuni à personne : c'est son propre code qu'il a entré.
  return partySize === null
    ? 'Ce code est le vôtre : ce sont vos amis qui l’entrent, depuis leurs billets.'
    : `Vous avez rejoint une tablée de ${partySize}.`;
}
