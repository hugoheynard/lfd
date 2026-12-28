import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { FolieEventLegalTextView } from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import type { HasPendingChanges } from '../../pim/catalogue/product-form/pending-changes.guard';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { LEGAL_LABELS, LegalService, type LegalTarget } from '../data/legal.service';
import { EMPTY_TEXT, type TextDraft, textDraftOf, textInputOf } from '../data/text-draft';
import { TextFields } from '../text-fields/text-fields';

type LoadState = 'loading' | 'error' | 'ready';

interface ArticleDraft {
  readonly heading: TextDraft;
  readonly body: TextDraft;
}
interface LegalDraft {
  readonly title: TextDraft;
  readonly articles: readonly ArticleDraft[];
}

const NEW_ARTICLE: ArticleDraft = { heading: EMPTY_TEXT, body: EMPTY_TEXT };

/**
 * **Un texte légal** : son brouillon, article par article. Enregistrer ne change rien en
 * ligne ; publier grave une version que les acheteurs acceptent, et qu'on relira toujours.
 */
@Component({
  selector: 'app-fe-legal-text-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    TextFields,
  ],
  templateUrl: './legal-text-page.html',
  styleUrl: './legal-text-page.scss',
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
})
export class LegalTextPage implements HasPendingChanges {
  private readonly api = inject(LegalService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gesture = new Gesture();

  /** `:companyId`, pour les CGV d'une société. */
  readonly companyId = input<string>();
  /** `:kind`, pour un texte du site. */
  readonly kind = input<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly text = signal<FolieEventLegalTextView | null>(null);
  private readonly siteWritable = signal(false);
  protected readonly editable = computed(() => {
    const text = this.text();
    return (
      text !== null &&
      this.permissions.can('folie_event_legal:write') &&
      (text.company !== null || this.siteWritable())
    );
  });
  /** On la lit, mais elle engage toutes les sociétés. */
  protected readonly reserved = computed(
    () =>
      this.text()?.company === null &&
      !this.siteWritable() &&
      this.permissions.can('folie_event_legal:write'),
  );

  protected readonly heading = computed(() => {
    const text = this.text();
    return text === null ? 'Texte légal' : LEGAL_LABELS[text.kind];
  });
  protected readonly subtitle = computed(() => {
    const text = this.text();
    if (text === null) {
      return '';
    }
    const { published, company } = text;
    const online =
      published === null
        ? 'Pas encore en ligne'
        : `Version ${published.number} en ligne depuis le ${startLabel(published.publishedAt)}` +
          (published.publishedByName === null ? '' : `, publiée par ${published.publishedByName}`);
    return `${company?.name ?? 'Tout le site'} · ${online}`;
  });

  private readonly saved = computed(() => JSON.stringify(draftOf(this.text())));
  readonly draft = linkedSignal({
    source: () => this.saved(),
    computation: () => untracked(() => draftOf(this.text())),
  });
  protected readonly unsaved = computed(() => JSON.stringify(this.draft()) !== this.saved());
  readonly canSave = computed(() => this.editable() && this.unsaved() && !this.gesture.busy());
  readonly canPublish = computed(
    () =>
      this.editable() &&
      !this.unsaved() &&
      !this.gesture.busy() &&
      this.text()?.unpublishedChanges === true,
  );

  /** Une sortie a été retenue : la suivante passe, sauf si la saisie a changé depuis. */
  private readonly warned = linkedSignal({ source: () => this.draft(), computation: () => false });
  protected readonly leaveWarned = computed(() => this.warned() && this.unsaved());
  private readonly leaving = viewChild('leaving', { read: ElementRef<HTMLElement> });

  constructor() {
    effect(() => this.leaving()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
    effect(() => {
      this.companyId();
      this.kind();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    if (this.text() === null) {
      this.state.set('loading');
    }
    try {
      const { texts, canWriteSiteTexts } = await this.api.list();
      const companyId = this.companyId();
      const found = texts.find((text) =>
        companyId === undefined
          ? text.company === null && text.kind === this.kind()
          : text.company?.id === companyId,
      );
      this.siteWritable.set(canWriteSiteTexts);
      this.text.set(found ?? null);
      this.state.set(found === undefined ? 'error' : 'ready');
    } catch {
      this.state.set('error');
    }
  }

  setTitle(title: TextDraft): void {
    this.draft.update((draft) => ({ ...draft, title }));
  }

  addArticle(): void {
    this.setArticles([...this.draft().articles, NEW_ARTICLE]);
  }

  setArticle(index: number, change: Partial<ArticleDraft>): void {
    this.setArticles(
      this.draft().articles.map((article, i) =>
        i === index ? { ...article, ...change } : article,
      ),
    );
  }

  removeArticle(index: number): void {
    this.setArticles(this.draft().articles.filter((_, i) => i !== index));
  }

  /** @param by -1 : plus haut ; 1 : plus bas. */
  moveArticle(index: number, by: -1 | 1): void {
    const articles = [...this.draft().articles];
    const [moved] = articles.splice(index, 1);
    if (moved !== undefined) {
      articles.splice(index + by, 0, moved);
      this.setArticles(articles);
    }
  }

  async save(): Promise<void> {
    const text = this.text();
    if (!this.canSave() || text === null) {
      return;
    }
    const { title, articles } = this.draft();
    const payload = {
      version: text.version,
      title: textInputOf(title),
      articles: articles.map(({ heading, body }) => ({
        heading: textInputOf(heading),
        body: textInputOf(body),
      })),
    };
    const done = await this.gesture.run('Ce texte n’a pas pu être enregistré.', () =>
      this.api.write(targetOf(text), payload),
    );
    if (done) {
      this.notify.success('Brouillon enregistré. Rien n’a changé en ligne.');
      await this.load();
    }
  }

  async publish(): Promise<void> {
    const text = this.text();
    if (!this.canPublish() || text === null) {
      return;
    }
    const done = await this.gesture.run('Ce texte n’a pas pu être publié.', () =>
      this.api.publish(targetOf(text), text.version),
    );
    if (done) {
      this.notify.success('Nouvelle version en ligne.');
      await this.load();
    }
  }

  /** La première sortie est retenue et dite ; la seconde passe. */
  canLeave(): boolean {
    if (!this.unsaved() || this.warned()) {
      return true;
    }
    this.warned.set(true);
    return false;
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.unsaved()) {
      event.preventDefault();
    }
  }

  private setArticles(articles: readonly ArticleDraft[]): void {
    this.draft.update((draft) => ({ ...draft, articles }));
  }
}

/** Un texte jamais écrit propose son titre d'usage ; ses articles sont à écrire. */
function draftOf(text: FolieEventLegalTextView | null): LegalDraft {
  const held = text?.draft ?? null;
  if (held === null) {
    return {
      title: { fr: text === null ? '' : LEGAL_LABELS[text.kind], en: '' },
      articles: [],
    };
  }
  return {
    title: textDraftOf(held.title),
    articles: held.articles.map(({ heading, body }) => ({
      heading: textDraftOf(heading),
      body: textDraftOf(body),
    })),
  };
}

function targetOf({ kind, company }: FolieEventLegalTextView): LegalTarget {
  return { kind, companyId: company?.id ?? null };
}
