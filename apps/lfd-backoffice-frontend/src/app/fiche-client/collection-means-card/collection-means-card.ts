import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { InitialCollectionMeansView } from '@lfd/backoffice-contracts';
import type { CollectionMeansName } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { longDay } from '../../comptabilite/collection-month-wording';
import {
  CollectionMeansChoice,
  type ShownCollectionMeans,
} from '../collection-means-choice/collection-means-choice';
import { COLLECTION_MEANS_LABELS } from '../collection-means-choice/collection-means-labels';

/** Ce que chaque moyen veut dire pour ce client, en une phrase. */
const MEANS_SENTENCES: Readonly<Record<CollectionMeansName, string>> = {
  sepa_debit: 'Ses factures sont prélevées sur son compte, avec le mandat qu’il a signé.',
  bank_transfer: 'Il vire à réception de facture : elle porte notre IBAN et la référence.',
  card_link: 'Chaque facture part avec un lien de paiement, qu’il règle par carte.',
};

/** Le prélèvement choisi, avant sa signature : rien ne part encore. */
const UNSIGNED_DEBIT =
  'Ses factures seront prélevées une fois son RIB saisi et le mandat signé, juste en dessous.';

/** L'état, sa phrase, et le seul geste qui convient. */
interface MeansState {
  readonly label: string;
  readonly sentence: string;
  readonly gesture: 'choose' | 'change';
}

/**
 * **Comment ce client règle son compte** : l'état en clair, une phrase, et un
 * seul bouton — « Choisir » tant que personne ne l'a fait, « Changer » ensuite.
 * Le pendant de la carte « Mode de facturation », au même dessin.
 *
 * Présentation : ce qui est choisi vient de la section, qui ouvre aussi le
 * panneau du premier choix. Changer un moyen déjà suivi reste le geste daté et
 * motivé de la comptabilité (`CollectionMeansChoice`), déplié ici.
 */
@Component({
  selector: 'app-collection-means-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CollectionMeansChoice,
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './collection-means-card.html',
  styleUrl: './collection-means-card.scss',
})
export class CollectionMeansCard {
  private readonly permissions = inject(PermissionsStore);

  readonly companyId = input.required<string>();
  /** Ce qui est choisi ; `null` : pas encore lu, ou illisible. */
  readonly view = input.required<InitialCollectionMeansView | null>();
  /** La lecture a échoué : la carte le dit, et offre de recommencer. */
  readonly failed = input(false);
  /** Un mandat signé et actif : il vaut choix du prélèvement. */
  readonly signed = input(false, { transform: booleanAttribute });

  readonly choose = output<void>();
  readonly retry = output<void>();
  readonly shownChange = output<ShownCollectionMeans | null>();
  readonly saved = output<void>();

  private readonly choice = viewChild(CollectionMeansChoice);
  protected readonly changing = signal(false);
  protected readonly canChange = computed(() => this.permissions.can('b2b_collection_means:write'));

  /** `null` : rien à dire encore, la carte charge ou a échoué. */
  protected readonly means = computed<MeansState | null>(() => {
    const view = this.view();
    if (view === null) {
      return null;
    }
    const chosen = view.chosen[0];
    if (chosen !== undefined) {
      const label = COLLECTION_MEANS_LABELS[chosen.means];
      return {
        // Faux pour `null` ET pour un champ absent : une API pas encore déployée ne
        // l'envoie pas, et la carte ne doit pas tomber pour une date.
        label: chosen.effectiveAt ? `${label}, à partir du ${longDay(chosen.effectiveAt)}` : label,
        sentence:
          chosen.means === 'sepa_debit' && !this.signed()
            ? UNSIGNED_DEBIT
            : MEANS_SENTENCES[chosen.means],
        gesture: 'change',
      };
    }
    return this.signed()
      ? {
          label: `${COLLECTION_MEANS_LABELS.sepa_debit}, par son mandat signé`,
          sentence: MEANS_SENTENCES.sepa_debit,
          gesture: 'change',
        }
      : {
          label: 'Moyen non choisi',
          sentence:
            'Personne n’a dit comment ce client règle : il est facturé au prélèvement en attendant qu’on le choisisse.',
          gesture: 'choose',
        };
  });

  protected open(): void {
    this.changing.set(true);
  }

  /** Refermer sans enregistrer : la section doit remontrer le moyen qui fait foi. */
  protected close(): void {
    this.choice()?.reset();
    this.changing.set(false);
  }

  protected onSaved(): void {
    this.changing.set(false);
    this.saved.emit();
  }
}
