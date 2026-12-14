import { HttpErrorResponse } from '@angular/common/http';
import { computed, effect, signal, type Signal, type WritableSignal } from '@angular/core';
import type {
  AdjustmentDraftResponse,
  AdjustmentDraftSavedView,
  AdjustmentDraftView,
  ProposalDraftReference,
} from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';

const CONFLICT = 409;
const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** L'enregistrement d'un brouillon : la révision lue (`0` : aucun brouillon lu) et la saisie. */
export interface AdjustmentDraftSave<P> {
  readonly revision: number;
  readonly payload: P;
}

/**
 * Ce que la fenêtre d'un geste donne à sa session de brouillon : trois
 * appels déjà liés à la commande et au geste, et la saisie.
 */
export interface AdjustmentDraftSessionOptions<P> {
  /** Lit le brouillon vivant du geste, ou `null`. */
  readonly read: () => Promise<AdjustmentDraftResponse<P>>;
  /** Range la saisie ; 409 : un collègue l'a modifiée depuis la révision lue. */
  readonly save: (request: AdjustmentDraftSave<P>) => Promise<AdjustmentDraftSavedView>;
  /** « Abandonner le brouillon ». */
  readonly abandon: () => Promise<void>;
  /** La saisie, telle que le brouillon la range. */
  readonly payload: Signal<P>;
  /** Une saisie qui ne dit encore rien : elle ne s'enregistre jamais. */
  readonly isEmpty: (payload: P) => boolean;
  /** Pose un brouillon lu dans la saisie ; `null` : la saisie repart vide. */
  readonly apply: (draft: AdjustmentDraftView<P> | null) => void;
  /** Vrai pendant que la proposition part : rien ne s'enregistre alors. */
  readonly held: Signal<boolean>;
  /** La pause de saisie avant d'enregistrer (`ADJUSTMENT_PAUSES.draftMs`). */
  readonly pauseMs: number;
}

/**
 * **Le brouillon d'un rattrapage à articles, côté fenêtre** (doc d'état
 * `le-pointage-et-les-rattrapages.md`) : la saisie en cours, rangée au
 * serveur et partagée par l'équipe.
 *
 * - Rien ne s'enregistre avant que la fenêtre ait appelé `load()` : on
 *   écraserait un brouillon qu'on n'a pas vu. La fenêtre l'appelle après
 *   avoir lu le bon remis, donc après les deux lectures.
 * - Une saisie vide ne s'enregistre pas : ouvrir la fenêtre n'écrit rien.
 * - La saisie s'enregistre après une pause, avec la révision lue. Un 409
 *   recharge le brouillon du collègue, jamais écrasé ; un autre échec se dit
 *   et n'est pas retenté tant que la saisie ne change pas.
 *
 * La session crée un `effect` : elle se construit dans un contexte
 * d'injection (un champ du composant).
 */
export class AdjustmentDraftSession<P> {
  private readonly id = signal<string | null>(null);
  private readonly revision = signal(0);
  /** Le brouillon a été lu : avant, rien ne s'enregistre. */
  private readonly ready = signal(false);
  private readonly json: Signal<string>;
  private readonly lastSaved: WritableSignal<string>;
  private readonly writing = signal(false);
  private readonly savedAtSignal = signal<string | null>(null);
  private readonly errorSignal = signal<string | null>(null);
  private readonly noteChangedSignal = signal(false);

  /** Un enregistrement ou un abandon est en cours. */
  readonly saving = this.writing.asReadonly();
  /** L'heure du dernier enregistrement connu, `HH:MM` ; `null` sans brouillon. */
  readonly savedAt = this.savedAtSignal.asReadonly();
  /** La phrase du dernier échec (lecture, enregistrement, abandon), ou `null`. */
  readonly error = this.errorSignal.asReadonly();
  /** Le bon remis a changé depuis le début de cette saisie. */
  readonly noteChanged = this.noteChangedSignal.asReadonly();
  readonly hasDraft = computed(() => this.id() !== null);
  /** « Enregistrement… », « Brouillon enregistré à HH:MM », ou rien. */
  readonly status = computed(() => {
    if (this.writing()) {
      return 'Enregistrement…';
    }
    const at = this.savedAtSignal();
    return at === null ? '' : `Brouillon enregistré à ${at}`;
  });
  /** Le brouillon que « Proposer » passe « proposé », à sa dernière révision ; `null` sans brouillon. */
  readonly reference = computed<ProposalDraftReference | null>(() => {
    const id = this.id();
    return id === null ? null : { id, revision: this.revision() };
  });

  constructor(private readonly options: AdjustmentDraftSessionOptions<P>) {
    this.json = computed(() => JSON.stringify(options.payload()));
    this.lastSaved = signal(this.json());
    effect((onCleanup) => {
      const json = this.json();
      if (
        !this.ready() ||
        this.writing() ||
        options.held() ||
        json === this.lastSaved() ||
        // Une saisie vide n'OUVRE pas de brouillon ; un brouillon qui existe
        // et qu'on vide s'enregistre vide, sinon la prochaine ouverture
        // rétablirait en silence ce qu'on a effacé.
        (options.isEmpty(options.payload()) && this.id() === null)
      ) {
        return;
      }
      const timer = setTimeout(() => void this.write(), options.pauseMs);
      onCleanup(() => clearTimeout(timer));
    });
  }

  /** Lit le brouillon et le pose dans la saisie ; ensuite seulement, la saisie s'enregistre. */
  async load(): Promise<void> {
    try {
      const { draft } = await this.options.read();
      this.take(draft);
    } catch (caught) {
      this.errorSignal.set(httpErrorMessage(caught, 'Le brouillon n’a pas pu être lu.'));
    } finally {
      this.ready.set(true);
    }
  }

  /** « Abandonner le brouillon » : il passe abandonné, et la saisie repart vide. */
  async abandon(): Promise<void> {
    this.writing.set(true);
    try {
      await this.options.abandon();
      this.errorSignal.set(null);
      this.take(null);
    } catch (caught) {
      this.errorSignal.set(httpErrorMessage(caught, 'Le brouillon n’a pas pu être abandonné.'));
    } finally {
      this.writing.set(false);
    }
  }

  /** « Réessayer » après un enregistrement refusé : la même saisie repart, sans attendre un changement. */
  async retry(): Promise<void> {
    if (this.writing()) {
      return;
    }
    await this.write();
  }

  private async write(): Promise<void> {
    const json = this.json();
    const payload = this.options.payload();
    this.writing.set(true);
    try {
      const saved = await this.options.save({ revision: this.revision(), payload });
      this.id.set(saved.id);
      this.revision.set(saved.revision);
      this.savedAtSignal.set(TIME.format(new Date()));
      this.errorSignal.set(null);
      this.lastSaved.set(json);
    } catch (caught) {
      this.errorSignal.set(httpErrorMessage(caught, 'Le brouillon n’a pas pu être enregistré.'));
      if (caught instanceof HttpErrorResponse && caught.status === CONFLICT) {
        await this.reload();
      } else {
        // Pas de nouvel essai tant que la saisie ne change pas.
        this.lastSaved.set(json);
      }
    } finally {
      this.writing.set(false);
    }
  }

  /** Un collègue a modifié le brouillon : on lit le sien, sans l'écraser. */
  private async reload(): Promise<void> {
    try {
      const { draft } = await this.options.read();
      this.take(draft);
    } catch {
      this.lastSaved.set(this.json());
    }
  }

  /** Pose un brouillon lu (ou aucun) : la saisie d'abord, puis ce qu'il dit de lui-même. */
  private take(draft: AdjustmentDraftView<P> | null): void {
    this.options.apply(draft);
    this.id.set(draft?.id ?? null);
    this.revision.set(draft?.revision ?? 0);
    this.noteChangedSignal.set(draft?.noteChanged ?? false);
    this.savedAtSignal.set(draft === null ? null : TIME.format(new Date(draft.updatedAt)));
    this.lastSaved.set(this.json());
  }
}
