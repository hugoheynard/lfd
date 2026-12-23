import {
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type {
  AnswerFolieEventAllergiesPayload,
  FolieEventAllergyOptionsView,
} from '@lfd/folie-event-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldInlineConfirmComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { type Choice, ChoiceList } from '../../shared/choice-list/choice-list';
import { formatMoment } from '../../shared/format';
import { Gesture } from '../../shared/gesture';
import { TableApi } from '../../shared/table/table-api';
import { AllergenFamily, type AllergyChoice, choiceKey } from '../allergen-family/allergen-family';

type Answer = AnswerFolieEventAllergiesPayload['answer'];

const ANSWERS: readonly Choice<Answer>[] = [
  { key: 'none', label: 'Aucune allergie' },
  { key: 'declared', label: 'Une ou plusieurs' },
];

/**
 * 🔴 **La réponse d'un convive sur ses allergies**, une donnée de santé. L'écran
 * dit qu'elle est reçue et quand, jamais ce qu'elle contient : le lien a pu
 * passer par d'autres mains. La saisie ne vit que dans ce composant ; elle se
 * vide après l'envoi, et quand on quitte la page.
 */
@Component({
  selector: 'app-allergy-answer',
  imports: [
    AllergenFamily,
    ChoiceList,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldInlineConfirmComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './allergy-answer.html',
  styleUrl: './allergy-answer.scss',
  // Le navigateur garde parfois la page entière pour le retour en arrière.
  host: { '(window:pagehide)': 'clear()' },
})
export class AllergyAnswer {
  private readonly api = inject(TableApi);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  protected readonly gesture = new Gesture();
  protected readonly answers = ANSWERS;

  readonly token = input.required<string>();
  /** `null` : rien ne se demande ; une réponse déjà donnée s'efface quand même. */
  readonly options = input.required<FolieEventAllergyOptionsView | null>();
  /** ISO ; `null` : pas de réponse. */
  readonly answeredAt = input.required<string | null>();
  readonly open = input.required<boolean>();
  readonly changed = output();

  protected readonly answer = signal<Answer | null>(null);
  protected readonly chosen = signal<ReadonlySet<string>>(new Set());
  protected readonly note = signal('');
  protected readonly consent = signal(false);
  protected readonly replacing = signal(false);
  /** Le dernier geste d'ici : il vaut avant même que la page se relise. */
  protected readonly done = signal<'sent' | 'erased' | null>(null);

  protected readonly received = computed(
    () => this.done() === 'sent' || (this.done() !== 'erased' && this.answeredAt() !== null),
  );
  protected readonly receivedAt = computed(() => {
    const at = this.answeredAt();
    return at === null ? null : formatMoment(at);
  });
  protected readonly asking = computed(
    () => this.open() && this.options() !== null && (!this.received() || this.replacing()),
  );

  /** Ce qui part : une famille cochée entière remplace ses éléments. */
  private readonly choices = computed<readonly AllergyChoice[]>(() =>
    (this.options()?.categories ?? []).flatMap(({ key, entries }): readonly AllergyChoice[] => {
      const family = { kind: 'category', key } as const;
      return this.chosen().has(choiceKey(family))
        ? [family]
        : entries
            .map(({ code }) => ({ kind: 'entry', key: code }) as const)
            .filter((entry) => this.chosen().has(choiceKey(entry)));
    }),
  );
  protected readonly ready = computed(
    () =>
      this.consent() &&
      (this.answer() === 'none' ||
        (this.answer() === 'declared' && (this.choices().length > 0 || this.note().trim() !== ''))),
  );

  protected toggle(choice: AllergyChoice): void {
    const key = choiceKey(choice);
    this.chosen.update((before) => {
      const after = new Set(before);
      if (!after.delete(key)) {
        after.add(key);
      }
      return after;
    });
  }

  protected clear(): void {
    this.answer.set(null);
    this.chosen.set(new Set());
    this.note.set('');
    this.consent.set(false);
  }

  protected stopReplacing(): void {
    this.clear();
    this.replacing.set(false);
    this.heading()?.nativeElement.focus();
  }

  protected async send({ consentVersion }: FolieEventAllergyOptionsView): Promise<void> {
    const answer = this.answer();
    if (answer === null || !this.ready()) {
      return;
    }
    const declared = answer === 'declared';
    const sent = await this.gesture.run(() =>
      this.api.answerAllergies(this.token(), {
        answer,
        choices: declared ? this.choices() : [],
        note: declared ? this.note().trim() : '',
        consentGiven: true,
        consentVersion,
      }),
    );
    if (sent) {
      this.done.set('sent');
      this.stopReplacing();
      this.changed.emit();
    }
  }

  protected async erase(): Promise<void> {
    if (await this.gesture.run(() => this.api.eraseAllergies(this.token()))) {
      this.done.set('erased');
      this.stopReplacing();
      this.changed.emit();
    }
  }
}
