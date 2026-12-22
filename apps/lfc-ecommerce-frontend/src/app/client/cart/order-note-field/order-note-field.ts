import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FoldCalloutComponent, FoldTextareaComponent } from 'fold-ng';

import { ClientCopyService } from '../../copy/client-copy.service';
import { OrderNote } from '../order-note.service';

/**
 * **« Un mot pour nous »**, au panier : la note du client sur sa commande,
 * facultative. La saisie vit dans {@link OrderNote}, qui la fait partir avec
 * la passation.
 */
@Component({
  selector: 'app-order-note-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldTextareaComponent],
  templateUrl: './order-note-field.html',
  styleUrl: './order-note-field.scss',
})
export class OrderNoteField {
  protected readonly t = inject(ClientCopyService).t;
  protected readonly note = inject(OrderNote);
}
