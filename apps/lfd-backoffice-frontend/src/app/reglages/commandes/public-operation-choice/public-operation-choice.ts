import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import type { OrderOpeningView } from '@lfd/contracts';
import type { CommerceOperationView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldPanelHostService } from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import { emptyShopWarning, publicOperationsOf } from '../public-operation-words';
import { SettingRow } from '../setting-row/setting-row';
import {
  PublicOperationDialog,
  type PublicOperationDialogData,
} from './public-operation-dialog/public-operation-dialog';

/** `forbidden` : pas le droit de lire les opérations — ce n'est pas une liste vide. */
type OperationsState = 'loading' | 'error' | 'forbidden' | 'ready';

/**
 * **Ce que voient les particuliers** : tout le catalogue, ou une opération
 * seule (`documentation/operations-datees/plan-galette-des-rois-b2c.md`, G5).
 *
 * La ligne dit ce qui est montré, et avertit quand ce choix ne montre plus
 * rien ; le dialogue choisit et enregistre. Les opérations viennent de la lecture de l'écran
 * Opérations, sous son droit (`lfc_operations:read`) : sans lui, on peut
 * toujours revenir à tout le catalogue.
 */
@Component({
  selector: 'app-public-operation-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, SettingRow],
  templateUrl: './public-operation-choice.html',
  styleUrl: './public-operation-choice.scss',
})
export class PublicOperationChoice implements OnInit {
  private readonly api = inject(CommerceOperationsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly panelHost = inject(FoldPanelHostService);

  /** La clé servie ; `null` = tout le catalogue. */
  readonly operationKey = input.required<string | null>();
  /** Les commandes des particuliers sont ouvertes : la confirmation en dépend. */
  readonly ordersOpen = input.required<boolean>();
  readonly canWrite = input.required<boolean>();
  /** Le réglage relu après un envoi accepté. */
  readonly changed = output<OrderOpeningView>();

  protected readonly state = signal<OperationsState>('loading');
  private readonly operations = signal<readonly CommerceOperationView[]>([]);
  private readonly offered = computed(() => publicOperationsOf(this.operations()));

  /** Une seule réponse possible, déjà en place : rien à choisir. */
  protected readonly canChoose = computed(
    () =>
      this.canWrite() &&
      this.state() !== 'loading' &&
      (this.operationKey() !== null || this.offered().length > 0),
  );

  /** Pourquoi il n'y a rien à choisir ; `null` quand le geste est là. */
  protected readonly hint = computed(() =>
    this.canWrite() && this.state() === 'ready' && !this.canChoose()
      ? 'Aucune opération en cours ou à venir ne vise les particuliers. Préparez-en une dans Opérations pour ne montrer qu’elle.'
      : null,
  );

  protected readonly current = computed(() => {
    const key = this.operationKey();
    if (key === null) {
      return 'Tout le catalogue';
    }
    const name = this.operations().find((operation) => operation.key === key)?.name.fr ?? key;
    return `Une opération, « ${name} »`;
  });

  /** Jugé sur une liste LUE : une panne ne dit pas que l'opération a disparu. */
  protected readonly warning = computed(() => {
    const key = this.operationKey();
    return key === null || this.state() !== 'ready'
      ? null
      : emptyShopWarning(key, this.operations());
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.permissions.can('lfc_operations:read')) {
      this.state.set('forbidden');
      return;
    }
    this.state.set('loading');
    try {
      this.operations.set(await this.api.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected edit(): void {
    const data: PublicOperationDialogData = {
      operations: this.offered(),
      operationKey: this.operationKey(),
      ordersOpen: this.ordersOpen(),
    };
    void this.panelHost
      .open<PublicOperationDialogData, OrderOpeningView>(PublicOperationDialog, { data })
      .closed.then((view) => {
        if (view !== undefined) {
          this.changed.emit(view);
        }
      });
  }
}
