import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type OnInit,
  output,
  signal,
} from '@angular/core';
import type { CommerceOperationView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  type FoldSelectOption,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CommerceOperationsService } from '../../../operations/commerce-operations.service';
import {
  emptyShopWarning,
  operationAloneEffect,
  publicOperationsOf,
  SIDE_ARTICLE_HINT,
  wholeCatalogueEffect,
} from '../public-operation-words';

/** `forbidden` : pas le droit de lire les opérations — ce n'est pas une liste vide. */
type OperationsState = 'loading' | 'error' | 'forbidden' | 'ready';

/** La valeur « tout le catalogue » : aucune clé d'opération n'est vide. */
const WHOLE_CATALOGUE = '';

/**
 * **Ce que voient les particuliers** : tout le catalogue, ou une opération
 * seule (`documentation/operations-datees/plan-galette-des-rois-b2c.md`, G5).
 *
 * Le composant propose et dit l'effet ; la carte « Ouverture » envoie, relit et
 * montre un refus. Les opérations viennent de la lecture de l'écran
 * Opérations, sous son droit (`lfc_operations:read`) : sans lui, on peut
 * toujours revenir à tout le catalogue.
 */
@Component({
  selector: 'app-public-operation-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './public-operation-choice.html',
  styleUrl: './public-operation-choice.scss',
})
export class PublicOperationChoice implements OnInit {
  private readonly api = inject(CommerceOperationsService);
  private readonly permissions = inject(PermissionsStore);

  /** La clé servie ; `null` = tout le catalogue. */
  readonly operationKey = input.required<string | null>();
  /** Les commandes des particuliers sont ouvertes : la confirmation en dépend. */
  readonly ordersOpen = input.required<boolean>();
  readonly canWrite = input.required<boolean>();
  /** Un envoi de la carte est en vol. */
  readonly busy = input(false);
  /** Le choix confirmé : une clé, ou `null` pour tout le catalogue. */
  readonly chosen = output<string | null>();

  protected readonly state = signal<OperationsState>('loading');
  private readonly operations = signal<readonly CommerceOperationView[]>([]);
  private readonly offered = computed(() => publicOperationsOf(this.operations()));

  protected readonly sideArticleHint = SIDE_ARTICLE_HINT;

  /** Le choix en cours ; il revient à celui servi dès que celui-ci change. */
  protected readonly draft = linkedSignal(() => this.operationKey() ?? WHOLE_CATALOGUE);

  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => [
    { value: WHOLE_CATALOGUE, label: 'Tout le catalogue' },
    ...this.offered().map(({ key, name }) => ({ value: key, label: `Une opération : ${name.fr}` })),
  ]);

  /** Une seule réponse possible, déjà en place : rien à choisir. */
  protected readonly canChoose = computed(
    () => this.canWrite() && (this.operationKey() !== null || this.offered().length > 0),
  );

  protected readonly current = computed(() => {
    const key = this.operationKey();
    if (key === null) {
      return 'tout le catalogue';
    }
    const name = this.operations().find((operation) => operation.key === key)?.name.fr ?? key;
    return `une opération, « ${name} »`;
  });

  /** Jugé sur une liste LUE : une panne ne dit pas que l'opération a disparu. */
  protected readonly warning = computed(() => {
    const key = this.operationKey();
    return key === null || this.state() !== 'ready'
      ? null
      : emptyShopWarning(key, this.operations());
  });

  protected readonly canSave = computed(
    () => !this.busy() && this.draft() !== (this.operationKey() ?? WHOLE_CATALOGUE),
  );

  protected readonly effect = computed(() => {
    const operation = this.offered().find(({ key }) => key === this.draft());
    return operation === undefined
      ? wholeCatalogueEffect(this.ordersOpen())
      : operationAloneEffect(operation, this.ordersOpen());
  });

  /** Tout remettre en vente d'un clic se confirme en alerte. */
  protected readonly intent = computed(() =>
    this.draft() === WHOLE_CATALOGUE && this.ordersOpen() ? 'warning' : 'primary',
  );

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

  protected save(): void {
    const key = this.draft();
    this.chosen.emit(key === WHOLE_CATALOGUE ? null : key);
  }
}
