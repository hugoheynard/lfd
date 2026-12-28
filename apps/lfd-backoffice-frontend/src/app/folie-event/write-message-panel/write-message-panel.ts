import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieEventEventView,
  FolieEventMessageAudienceView,
  WriteFolieEventMessagePayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { type Lang, LangSwitch } from '../../shared/lang-switch/lang-switch';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { TicketingService } from '../data/ticketing.service';

export interface WriteMessagePanelData {
  readonly event: FolieEventEventView;
}

/**
 * **Écrire aux inscrits d'une séance.** On voit à combien d'adresses le message
 * part, on peut se l'envoyer d'abord, puis on confirme : un message parti ne se
 * reprend pas. La clé d'intention suit le contenu, pour l'envoi comme pour l'essai.
 */
@Component({
  selector: 'app-fe-write-message-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTextareaComponent,
    LangSwitch,
  ],
  templateUrl: './write-message-panel.html',
  styleUrl: './write-message-panel.scss',
})
export class WriteMessagePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(TicketingService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly data = input.required<WriteMessagePanelData>();

  readonly sessionId = signal<string | null>(null);
  readonly subject = signal('');
  readonly body = signal('');
  readonly englishSubject = signal('');
  readonly englishBody = signal('');
  protected readonly langs: readonly Lang[] = ['fr', 'en'];
  protected readonly lang = signal<Lang>('fr');
  /** Pas de point sur un message pas encore écrit ; l'anglais est entier ou absent. */
  protected readonly missing = computed<readonly Lang[]>(() => {
    const [fr, en] = [
      written(this.subject(), this.body()),
      written(this.englishSubject(), this.englishBody()),
    ];
    return [
      ...(fr === 'part' || (fr === 'none' && en !== 'none') ? (['fr'] as const) : []),
      ...(en === 'part' || (en === 'none' && fr === 'whole') ? (['en'] as const) : []),
    ];
  });
  protected readonly hint = computed(() => {
    const missing = this.missing();
    if (missing.includes('fr')) {
      return 'Il manque l’objet ou le message en français.';
    }
    if (!missing.includes('en')) {
      return undefined;
    }
    return written(this.englishSubject(), this.englishBody()) === 'part'
      ? 'Il manque l’objet ou le message en anglais.'
      : 'L’anglais manque : tout le monde recevra le français.';
  });
  /** Avant de partir, le message se relit avec son nombre d'adresses, à la place du formulaire. */
  readonly confirming = signal(false);
  protected readonly audience = signal<FolieEventMessageAudienceView | null>(null);
  protected readonly audienceFailed = signal(false);

  protected readonly sessions = computed(() =>
    this.data().event.sessions.map(({ id, startsAt }) => ({
      value: id,
      label: startLabel(startsAt),
    })),
  );
  protected readonly chosenSession = computed(() => {
    const sessions = this.sessions();
    return this.sessionId() ?? (sessions.length === 1 ? (sessions[0]?.value ?? null) : null);
  });

  readonly payload = computed((): WriteFolieEventMessagePayload | null => {
    const sessionId = this.chosenSession();
    const [subject, body, enSubject, enBody] = [
      this.subject().trim(),
      this.body().trim(),
      this.englishSubject().trim(),
      this.englishBody().trim(),
    ];
    // L'anglais est entier ou absent.
    if (
      sessionId === null ||
      subject === '' ||
      body === '' ||
      (enSubject === '') !== (enBody === '')
    ) {
      return null;
    }
    return {
      sessionId,
      fr: { subject, body },
      en: enSubject === '' ? null : { subject: enSubject, body: enBody },
    };
  });
  readonly ready = computed(() => this.payload() !== null && !this.gesture.busy());
  readonly canSend = computed(() => this.ready() && (this.audience()?.addresses ?? 0) > 0);

  protected readonly audienceText = computed(() => {
    const audience = this.audience();
    return audience === null ? null : audienceText(audience, this.englishBody().trim() !== '');
  });
  protected readonly addresses = computed(() => addressesText(this.audience()?.addresses ?? 0));

  constructor() {
    effect(() => {
      const sessionId = this.chosenSession();
      untracked(() => void this.count(sessionId));
    });
    // Un texte retouché après « Envoyer » se confirme de nouveau.
    effect(() => {
      this.payload();
      untracked(() => this.confirming.set(false));
    });
  }

  async count(sessionId = this.chosenSession()): Promise<void> {
    this.audience.set(null);
    this.audienceFailed.set(false);
    if (sessionId === null) {
      return;
    }
    try {
      const audience = await this.api.messageAudience(this.data().event.id, sessionId);
      if (sessionId === this.chosenSession()) {
        this.audience.set(audience);
      }
    } catch {
      if (sessionId === this.chosenSession()) {
        this.audienceFailed.set(true);
      }
    }
  }

  protected close(): void {
    this.ref.close();
  }

  async test(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.ready()) {
      return;
    }
    const { id } = this.data().event;
    const done = await this.gesture.run('L’essai n’a pas pu partir.', () =>
      sentOnce(this.intents, `essai ${JSON.stringify(payload)}`, (key) =>
        this.api.testMessage(id, payload, key),
      ),
    );
    if (done) {
      this.notify.success('Essai envoyé à votre adresse.');
    }
  }

  async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.canSend()) {
      return;
    }
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    const { id } = this.data().event;
    const done = await this.gesture.run('Le message n’a pas pu partir.', async () => {
      await sentOnce(this.intents, JSON.stringify(payload), (key) =>
        this.api.sendMessage(id, payload, key),
      );
    });
    if (done) {
      this.notify.success('Message enregistré : l’envoi commence dans les cinq minutes.');
      this.ref.close(true);
    }
  }
}

function written(subject: string, body: string): 'none' | 'part' | 'whole' {
  const filled = [subject, body].filter((text) => text.trim() !== '').length;
  return filled === 0 ? 'none' : filled === 1 ? 'part' : 'whole';
}

function addressesText(count: number): string {
  return `${count.toLocaleString('fr-FR')} adresse${count > 1 ? 's' : ''}`;
}

/** Combien, en quelle langue, et en combien de temps : une urgence doit le savoir. */
function audienceText(
  { addresses, inEnglish, perHour }: FolieEventMessageAudienceView,
  hasEnglish: boolean,
): string {
  if (addresses === 0) {
    return 'Personne ne tient de billet pour cette séance.';
  }
  const english = inEnglish === 0 ? '' : ` ${englishText(inEnglish, hasEnglish)}`;
  const hours = Math.ceil(addresses / perHour);
  const pace = hours <= 1 ? 'en moins d’une heure' : `en ${hours} heures environ`;
  return `Le message part à ${addressesText(addresses)}, ${pace}.${english}`;
}

function englishText(count: number, hasEnglish: boolean): string {
  const many = count > 1;
  const said = count.toLocaleString('fr-FR');
  const taken = many ? 'ont pris leur billet' : 'a pris son billet';
  const reads = hasEnglish
    ? `${many ? 'le liront' : 'le lira'} en anglais`
    : `${many ? 'le recevront' : 'le recevra'} en français`;
  return `${said} ${taken} en anglais et ${reads}.`;
}
