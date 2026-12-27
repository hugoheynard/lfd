import { inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { IssueManualInvoicePayload, ManualQuotePayload } from '@lfd/backoffice-contracts';

import { httpErrorMessage } from '@lfd/endpoints';

import { EventsService } from '../../evenements/events.service';
import { NotifyService } from '../../notify.service';
import { GestureIntents } from '../../shared/gesture-intents';
import { ManualInvoicesService } from './manual-invoices.service';
import { ManualQuotesService } from './manual-quotes.service';

/**
 * **L'envoi d'une saisie libre** : émettre la facture, ou garder le
 * brouillon de devis ; puis ouvrir son détail.
 *
 * Chaque envoi porte la clé d'intention de son contenu : un double clic
 * n'émet qu'une facture, une saisie modifiée est une intention neuve. À
 * construire dans un contexte d'injection (un champ de composant).
 */
export class ManualInvoiceSubmission {
  private readonly api = inject(ManualInvoicesService);
  private readonly quotesApi = inject(ManualQuotesService);
  private readonly events = inject(EventsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly intents = new GestureIntents();

  private readonly busy = signal(false);
  private readonly failure = signal<string | null>(null);
  readonly issuing = this.busy.asReadonly();
  readonly error = this.failure.asReadonly();

  async issueInvoice(payload: IssueManualInvoicePayload): Promise<void> {
    // Une clé par contenu : le même contenu rejoué est la même intention.
    const subject = JSON.stringify(payload);
    await this.run("La facture n'a pas pu être émise.", async () => {
      const id = await this.api.issue(payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success('Facture libre émise.');
      await this.router.navigate(['/finance/factures-libres', id]);
    });
  }

  /** Crée le brouillon de devis, ou modifie celui qu'on a ouvert ; puis son détail. */
  async saveQuote(quoteId: string | undefined, payload: ManualQuotePayload): Promise<void> {
    const subject = `${quoteId ?? 'new'}:${JSON.stringify(payload)}`;
    await this.run("Le devis n'a pas pu être enregistré.", async () => {
      const key = this.intents.keyFor(subject);
      let id = quoteId;
      if (id === undefined) {
        id = await this.quotesApi.create(payload, key);
      } else {
        await this.quotesApi.revise(id, payload, key);
      }
      this.intents.done(subject);
      this.notify.success('Devis enregistré.');
      await this.router.navigate(['/finance/devis', id]);
    });
  }

  /**
   * Crée le devis d'un événement, le lui rattache, puis revient à l'événement.
   * La clé n'est close qu'une fois les deux faits : après un rattachement
   * refusé, « Enregistrer » retrouve le même devis au lieu d'en créer un second.
   */
  async saveEventQuote(eventId: string, payload: ManualQuotePayload): Promise<void> {
    const subject = `event:${eventId}:${JSON.stringify(payload)}`;
    await this.run("Le devis de l'événement n'a pas pu être enregistré.", async () => {
      const id = await this.quotesApi.create(payload, this.intents.keyFor(subject));
      await this.events.setQuote(eventId, id);
      this.intents.done(subject);
      this.notify.success("Devis enregistré et rattaché à l'événement.");
      await this.router.navigate(['/evenements', eventId], { queryParams: { onglet: 'devis' } });
    });
  }

  private async run(fallback: string, gesture: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.failure.set(null);
    try {
      await gesture();
    } catch (caught) {
      this.failure.set(httpErrorMessage(caught, fallback));
    } finally {
      this.busy.set(false);
    }
  }
}
