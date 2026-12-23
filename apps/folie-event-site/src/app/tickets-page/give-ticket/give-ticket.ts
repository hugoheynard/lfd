import { Component, computed, inject, input, output, signal } from '@angular/core';
import type { FolieEventPublicTransferView } from '@lfd/folie-event-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { Gesture } from '../../shared/gesture';
import { PublicApi } from '../../shared/public-api';

/**
 * **Donner ce billet** : un nom, une adresse, et la personne reçoit un lien.
 * Le billet reste à moi, QR compris, tant qu'elle ne l'a pas accepté ; d'ici là
 * je peux le reprendre, si je me suis trompé d'adresse par exemple.
 */
@Component({
  selector: 'app-give-ticket',
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent],
  templateUrl: './give-ticket.html',
  styleUrl: './give-ticket.scss',
})
export class GiveTicket {
  private readonly api = inject(PublicApi);
  protected readonly gesture = new Gesture();

  readonly ticketId = input.required<string>();
  readonly transfer = input.required<FolieEventPublicTransferView>();
  readonly token = input.required<string>();
  readonly changed = output();

  protected readonly writing = signal(false);
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly ready = computed(
    () => this.name().trim() !== '' && this.email().includes('@'),
  );
  protected readonly offeredTo = computed(() => {
    const transfer = this.transfer();
    return transfer.state === 'offered' ? transfer.recipientName : null;
  });

  protected async give(): Promise<void> {
    if (!this.ready()) {
      return;
    }
    const to = { name: this.name().trim(), email: this.email().trim() };
    if (await this.gesture.run(() => this.api.giveTicket(this.token(), this.ticketId(), to))) {
      this.writing.set(false);
      this.changed.emit();
    }
  }

  /** Accepté entre-temps, il n'y a plus rien à reprendre : la liste relue le dit. */
  protected async takeBack(): Promise<void> {
    if (await this.gesture.run(() => this.api.takeBackTicket(this.token(), this.ticketId()))) {
      this.changed.emit();
    }
  }
}
