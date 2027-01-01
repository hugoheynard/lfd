import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import type {
  FolieEventPublicEventView,
  FolieEventSelectionView,
} from '@lfd/folie-event-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldInputComponent,
  FoldSelectComponent,
  FoldTicketComponent,
} from 'fold-ng';

import { EntryRules } from '../../shared/entry-rules/entry-rules';
import { formatMoment, formatPrice } from '../../shared/format';
import { Gesture } from '../../shared/gesture';
import { PurchaseApi, type SelectionKey } from '../../shared/purchase/purchase-api';
import { COUNTRIES } from './countries';

/**
 * **Relire avant de payer** : les places à leur prix figé, le code, l'adresse
 * de facturation, et les conditions à accepter. Tous les montants sont ceux de l'API ; l'écran n'en calcule
 * aucun.
 */
@Component({
  selector: 'app-review-step',
  imports: [
    EntryRules,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldInputComponent,
    FoldSelectComponent,
    FoldTicketComponent,
  ],
  templateUrl: './review-step.html',
  styleUrl: './review-step.scss',
})
export class ReviewStep {
  private readonly api = inject(PurchaseApi);
  protected readonly promoGesture = new Gesture();
  protected readonly payGesture = new Gesture();
  protected readonly countries = COUNTRIES;

  readonly selection = input.required<FolieEventSelectionView>();
  readonly key = input.required<SelectionKey>();
  /** Pour nommer les tarifs ; `null` tant que la page de la soirée n'est pas lue. */
  readonly event = input.required<FolieEventPublicEventView | null>();
  /** La sélection a changé : à relire. */
  readonly changed = output();

  /** Le champ du code reste fermé : vide et visible, il ferait chercher un code qu'on n'a pas. */
  protected readonly typingCode = signal(false);
  protected readonly code = signal('');
  private readonly billing = computed(() => this.selection().billing);
  protected readonly line1 = linkedSignal(() => this.billing()?.line1 ?? '');
  protected readonly line2 = linkedSignal(() => this.billing()?.line2 ?? '');
  protected readonly postalCode = linkedSignal(() => this.billing()?.postalCode ?? '');
  protected readonly city = linkedSignal(() => this.billing()?.city ?? '');
  protected readonly country = linkedSignal(() => this.billing()?.countryCode ?? 'FR');
  protected readonly asCompany = linkedSignal(() => this.billing()?.companyName != null);
  protected readonly companyName = linkedSignal(() => this.billing()?.companyName ?? '');
  protected readonly siren = linkedSignal(() => this.billing()?.siren ?? '');
  protected readonly vatNumber = linkedSignal(() => this.billing()?.vatNumber ?? '');

  /** Ce qu'on accepte. Une autre version, ou d'autres conditions d'entrée, décochent la case. */
  protected readonly terms = computed(() => this.selection().terms);
  private readonly termsRead = computed(() => {
    const terms = this.terms();
    return terms === null ? '' : `${terms.versionId} ${terms.entryPrint}`;
  });
  protected readonly accepted = linkedSignal({ source: this.termsRead, computation: () => false });

  protected readonly lines = computed(() =>
    this.selection().lines.map((line) => {
      const type = this.event()?.ticketTypes.find(({ id }) => id === line.ticketTypeId);
      const session = this.event()?.sessions.find(({ id }) => id === line.sessionId);
      return {
        id: line.id,
        count: line.count,
        name: type?.name.fr ?? 'Billet',
        moment: session === undefined ? null : formatMoment(session.startsAt),
        unit: formatPrice(line.paidUnitPriceCents),
        resale: line.resale,
      };
    }),
  );
  protected readonly total = computed(() => formatPrice(this.selection().totalCents));
  protected readonly discount = computed(() => {
    const { discountCents } = this.selection();
    return discountCents === 0 ? null : formatPrice(discountCents);
  });

  protected readonly ready = computed(
    () =>
      this.accepted() &&
      [this.line1(), this.postalCode(), this.city()].every((value) => value.trim() !== '') &&
      (!this.asCompany() || (this.companyName().trim() !== '' && this.siren().trim() !== '')),
  );

  protected async applyCode(): Promise<void> {
    const code = this.code().trim();
    if (
      code !== '' &&
      (await this.promoGesture.run(() => this.api.applyPromo(this.key(), { code })))
    ) {
      this.changed.emit();
    }
  }

  /** L'adresse, la case, puis le paiement engagé ; la relecture montre alors la carte. */
  protected async pay(): Promise<void> {
    const terms = this.terms();
    if (!this.ready() || terms === null) {
      return;
    }
    await this.payGesture.run(async () => {
      await this.api.giveBilling(this.key(), {
        line1: this.line1(),
        line2: this.line2(),
        postalCode: this.postalCode(),
        city: this.city(),
        countryCode: this.country(),
        companyName: this.asCompany() ? this.companyName() : null,
        siren: this.asCompany() ? this.siren() : null,
        vatNumber: this.asCompany() ? this.vatNumber() : null,
      });
      const { versionId, entryPrint } = terms;
      await this.api.acceptTerms(this.key(), { versionId, entryPrint });
      await this.api.pay(this.key());
    });
    this.changed.emit();
  }
}
