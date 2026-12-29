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
import {
  COUNTER_PARTICULAR_SEARCH_MIN_LENGTH,
  type CounterParticularCard,
} from '@lfd/backoffice-contracts';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldSearchComponent,
} from 'fold-ng';

import { GestureIntents } from '../../shared/gesture-intents';
import { CounterParticularsService } from '../counter-particulars.service';
import type { ParticularPrefill } from '../event-supply-draft';
import { contactLineOf } from '../particular-contact';

/** L'accalmie avant de chercher : la durée d'une frappe. */
export const PARTICULAR_SEARCH_DELAY_MS = 300;

/** Le refus d'une création dont l'e-mail ou le téléphone est déjà celui d'une fiche. */
export const CONTACT_TAKEN = 'account.counter_particular.contact_taken';

/** Le sujet de l'intention de créer : une fiche à la fois. */
const CREATE_INTENT = 'create';

type SearchState = 'idle' | 'loading' | 'ready' | 'error';

/**
 * **Trouver LA personne, ou créer sa fiche** (`commande-particulier-reglee-en-boutique.md`, § 3).
 *
 * L'équipe CLIQUE sur la personne : aucun choix automatique, pas même à
 * résultat unique — une adresse mal entendue au téléphone rattacherait la
 * commande à quelqu'un d'autre. Seule exception, et ce n'en est pas une : la
 * fiche qu'on vient de créer, reconnue par l'identifiant que le serveur rend.
 *
 * Un 409 « contact déjà pris » ne publie aucun identifiant : l'écran relance
 * la recherche avec l'e-mail saisi, pour que la fiche existante apparaisse à
 * choisir.
 */
@Component({
  selector: 'app-particular-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldSearchComponent,
  ],
  templateUrl: './particular-picker.html',
  styleUrl: './particular-picker.scss',
})
export class ParticularPicker implements OnInit {
  private readonly api = inject(CounterParticularsService);
  private readonly intents = new GestureIntents();

  /** La personne choisie par l'équipe. */
  readonly chosen = output<CounterParticularCard>();
  /**
   * « Nouvelle fiche » : proposée là où l'on commande ; pas là où l'on ne fait
   * que regarder (« Voir pour un client », Réglages › Qui commande).
   */
  readonly allowCreate = input(true);
  /** Le geste que nomme une fiche à l'oreille : « Commander pour Jeanne Martin ». */
  readonly chooseVerb = input('Commander pour');
  /** Une personne déjà nommée ailleurs : la recherche part d'elle, le choix reste à faire. */
  readonly prefill = input<ParticularPrefill | null>(null);

  protected readonly delayMs = PARTICULAR_SEARCH_DELAY_MS;
  protected readonly query = signal('');
  protected readonly state = signal<SearchState>('idle');
  protected readonly results = signal<readonly CounterParticularCard[]>([]);
  /** Le numéro de la dernière recherche : une réponse plus ancienne est jetée. */
  private searchSeq = 0;

  protected readonly creating = signal(false);
  protected readonly firstName = signal('');
  protected readonly lastName = signal('');
  protected readonly email = signal('');
  protected readonly phone = signal('');
  protected readonly saving = signal(false);
  protected readonly createError = signal<string | null>(null);

  protected readonly canCreate = computed(
    () => this.firstName().trim() !== '' && this.phone().trim() !== '' && !this.saving(),
  );

  ngOnInit(): void {
    const prefill = this.prefill();
    if (prefill !== null) {
      this.firstName.set(prefill.firstName);
      this.lastName.set(prefill.lastName);
      this.email.set(prefill.email);
      this.phone.set(prefill.phone);
      void this.searchPrefilled(prefill.searches);
    }
  }

  /**
   * Un terme après l'autre, tant que personne ne répond ; à la fin, la fiche à
   * créer s'ouvre, préremplie. Une recherche tapée entre-temps l'emporte.
   */
  private async searchPrefilled(searches: readonly string[]): Promise<void> {
    for (const term of searches) {
      await this.search(term);
      if (this.query() !== term || this.state() !== 'ready' || this.results().length > 0) {
        return;
      }
    }
    if (this.allowCreate()) {
      this.creating.set(true);
    }
  }

  /** Cherche — en deçà de deux caractères, rien n'est demandé. */
  async search(query: string): Promise<void> {
    this.query.set(query);
    const q = query.trim();
    const seq = ++this.searchSeq;
    if (q.length < COUNTER_PARTICULAR_SEARCH_MIN_LENGTH) {
      this.results.set([]);
      this.state.set('idle');
      return;
    }
    this.state.set('loading');
    try {
      const found = await this.api.search(q);
      if (seq === this.searchSeq) {
        this.results.set(found);
        this.state.set('ready');
      }
    } catch {
      if (seq === this.searchSeq) {
        this.state.set('error');
      }
    }
  }

  protected retry(): void {
    void this.search(this.query());
  }

  protected choose(card: CounterParticularCard): void {
    this.chosen.emit(card);
  }

  protected openCreate(): void {
    this.creating.set(true);
    this.createError.set(null);
  }

  protected closeCreate(): void {
    this.creating.set(false);
    this.createError.set(null);
  }

  /**
   * « Nouvelle fiche » : prénom et téléphone exigés, nom de famille et e-mail
   * facultatifs (`commande-particulier-reglee-en-boutique.md`, § 8.5). Une fois par
   * intention ; la fiche créée se relit par son e-mail, ou à défaut son téléphone.
   */
  async create(): Promise<void> {
    if (!this.canCreate()) {
      return;
    }
    this.saving.set(true);
    this.createError.set(null);
    const email = this.email().trim();
    const lastName = this.lastName().trim();
    const phone = this.phone().trim();
    const lookup = email === '' ? phone : email;
    try {
      const id = await this.api.create(
        {
          firstName: this.firstName().trim(),
          ...(lastName === '' ? {} : { lastName }),
          ...(email === '' ? {} : { email }),
          phone,
        },
        this.intents.keyFor(CREATE_INTENT),
      );
      this.intents.done(CREATE_INTENT);
      await this.search(lookup);
      const created = this.results().find((card) => card.id === id);
      if (created !== undefined) {
        this.creating.set(false);
        this.chosen.emit(created);
      }
    } catch (error: unknown) {
      this.createError.set(httpErrorMessage(error, 'La fiche n’a pas pu être créée. Réessayez.'));
      if (httpErrorCode(error) === CONTACT_TAKEN) {
        // La fiche existe : la faire apparaître, pour que l'équipe la choisisse.
        this.intents.done(CREATE_INTENT);
        await this.search(lookup);
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** « Jeanne Martin », ou le prénom seul d'une fiche invitée. */
  protected nameOf(card: CounterParticularCard): string {
    return `${card.firstName} ${card.lastName}`.trim();
  }

  /** E-mail (ou « sans e-mail ») et téléphone tels que servis — masqués —, et la nature de la fiche. */
  protected detailOf(card: CounterParticularCard): string {
    return `${contactLineOf(card)} · ${card.connectable ? 'compte' : 'invité'}`;
  }

  protected noShowLabel(count: number): string {
    return count > 1 ? `${String(count)} commandes non retirées` : '1 commande non retirée';
  }
}
