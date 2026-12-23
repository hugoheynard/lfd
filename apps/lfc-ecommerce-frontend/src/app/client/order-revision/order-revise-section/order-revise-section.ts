import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { OrderChangeRequestStatusView, OrderRevisability } from '@lfd/contracts/shop-values';
import { FoldButtonComponent } from 'fold-ng';

import { ClientLocale } from '../../client-locale.service';
import { ClientCopyService } from '../../copy/client-copy.service';
import { OrderRevisionGateway } from '../order-revision.gateway';
import { changeRequestNoteOf, reviseOfferOf, type ReviseOffer } from '../revision-wording';

/**
 * **« Modifier ma commande » dans le tiroir** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »), à côté de
 * l'annulation et sous la même forme. Un lien : il mène à une page, qui
 * survit à un rechargement.
 *
 * Le serveur dit si la commande se modifie (`revisability` de
 * `GET /orders/:id`, la règle du geste : carte, heure limite, fournil,
 * comptabilité) ; le tiroir le relit à son ouverture, comme l'annulation.
 * Une indication, pas une promesse : le devis relit tout. Une lecture échouée
 * ne montre rien — l'annulation, juste dessous, dit déjà l'échec.
 *
 * Après l'heure limite (M4), le bouton devient « Demander une modification »,
 * vers la même page ; une demande en attente le remplace par « en attente de
 * notre réponse », et la dernière réponse se lit au-dessus.
 */
@Component({
  selector: 'app-order-revise-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, RouterLink],
  templateUrl: './order-revise-section.html',
  styleUrl: './order-revise-section.scss',
})
export class OrderReviseSection implements OnInit {
  readonly orderId = input.required<string>();

  /**
   * Le reçu de la vente se télécharge-t-il ? Dit au tiroir, qui porte le bouton :
   * la réponse est dans le détail que cette section relit déjà, une seconde
   * lecture de la même commande ne dirait rien de plus.
   */
  readonly receiptAvailability = output<boolean>();

  private readonly gateway = inject(OrderRevisionGateway);
  private readonly copy = inject(ClientCopyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(ClientLocale).current;

  protected readonly c = computed(() => this.copy.t().orders.revision);
  private readonly revisability = signal<OrderRevisability | null>(null);
  /** Encaissée par carte (plan S1) : la différence se paie ou se rembourse sur la carte. */
  private readonly paidByCard = signal(false);
  private readonly changeRequest = signal<OrderChangeRequestStatusView | null>(null);

  /** La dernière demande de modification, dite ; `null` sans demande. */
  protected readonly requestSaid = computed(() =>
    changeRequestNoteOf(this.changeRequest(), this.c()),
  );
  /** Une demande attend notre réponse : on n'en propose pas une seconde. */
  protected readonly requestPending = computed(() => this.changeRequest()?.status === 'pending');

  protected readonly offer = computed<ReviseOffer>(() => {
    const revisability = this.revisability();
    return revisability === null
      ? { kind: 'none' }
      : reviseOfferOf(revisability, this.locale(), this.c(), this.paidByCard());
  });

  protected readonly untilSaid = computed(() => {
    const offer = this.offer();
    return offer.kind === 'revise' ? offer.until : null;
  });

  protected readonly cardNote = computed(() => {
    const offer = this.offer();
    return offer.kind === 'revise' ? offer.cardNote : null;
  });

  protected readonly requestNote = computed(() => {
    const offer = this.offer();
    return offer.kind === 'request' ? offer.note : '';
  });

  protected readonly refusalSaid = computed(() => {
    const offer = this.offer();
    return offer.kind === 'refused' ? offer.sentence : '';
  });

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    const [detail, request] = await Promise.all([
      this.gateway.order(this.orderId()),
      this.gateway.changeRequest(this.orderId()),
    ]);
    this.revisability.set(detail?.revisability ?? null);
    this.paidByCard.set(detail?.paymentStatus === 'paid');
    this.changeRequest.set(request);
    // Un tiroir refermé pendant la lecture n'écoute plus : émettre lèverait.
    if (!this.destroyRef.destroyed) {
      this.receiptAvailability.emit(detail?.receiptAvailable === true);
    }
  }
}
