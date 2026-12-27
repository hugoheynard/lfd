import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { FoldCheckboxComponent } from 'fold-ng';

import { ClientContext } from '../../client-context.service';
import { ClientCopyService } from '../../copy/client-copy.service';
import { ClientSeparateInvoice } from '../separate-invoice.service';

/**
 * **« Facturer cette commande à part »**, au panier : une case non cochée, qui
 * ne paraît que si la société affichée peut le demander. Le choix vit dans
 * {@link ClientSeparateInvoice}, qui le fait partir avec la passation au compte.
 */
@Component({
  selector: 'app-separate-invoice-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCheckboxComponent],
  templateUrl: './separate-invoice-field.html',
})
export class SeparateInvoiceField {
  protected readonly t = inject(ClientCopyService).t;
  protected readonly separate = inject(ClientSeparateInvoice);

  constructor() {
    const context = inject(ClientContext);
    effect(() => {
      context.prefix();
      untracked(() => {
        this.separate.ensure();
      });
    });
  }
}
