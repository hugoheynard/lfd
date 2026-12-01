import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { ClientContext } from '../../client-context.service';
import { ClientCopyService } from '../../copy/client-copy.service';
import { ClientExternalOrderNumber } from '../external-order-number.service';

/**
 * **« Votre référence de commande »**, au panier (plan
 * `documentation/commandes/passation/reference-de-commande-du-client.md`,
 * § 2) : le numéro du bon de commande que le logiciel d'achats du client
 * émet, facultatif. Le champ ne paraît que si la société affichée en donne ;
 * la saisie vit dans {@link ClientExternalOrderNumber}, qui la fait partir
 * avec la passation.
 */
@Component({
  selector: 'app-external-order-number-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldInputComponent],
  templateUrl: './external-order-number-field.html',
  styleUrl: './external-order-number-field.scss',
})
export class ExternalOrderNumberField {
  protected readonly t = inject(ClientCopyService).t;
  protected readonly reference = inject(ClientExternalOrderNumber);

  constructor() {
    // Lu pour chaque espace affiché, une fois : la brique garde la réponse.
    const context = inject(ClientContext);
    effect(() => {
      context.prefix();
      untracked(() => {
        this.reference.ensure();
      });
    });
  }
}
