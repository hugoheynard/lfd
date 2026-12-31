import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TILE_WIDTHS, sizedMedia } from '@lfd/front-ops/media-source';
import type { FocalPoint, LibraryMediaView, MediaFactsView } from '@lfd/pim-contracts';
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  type FoldPanelDefaults,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldSearchComponent,
} from 'fold-ng';

import { MediaImagesApi } from '../../../mediatheque/data/media-images-api';

/**
 * Charge d'ouverture : ce que le porteur porte DÉJÀ.
 *
 * 🔴 Le panneau s'en sert pour montrer ces images comme déjà prises plutôt que
 * de les laisser choisir et les ignorer ensuite. Un écran qui accepte un geste
 * sans effet apprend à se méfier de lui.
 */
export interface LibraryPickerData {
  readonly already: readonly string[];
  /**
   * UNE image, pas une liste : désigner en remplace la désignation précédente.
   * Absent : plusieurs, dans l'ordre où on les désigne. L'image d'une info de
   * vitrine n'en porte qu'une (`boutique-rayon-layout.md`, D3).
   */
  readonly single?: boolean;
}

/**
 * Une image retenue : ce dont le porteur a besoin pour la porter.
 *
 * 🔴 Les faits MESURÉS voyagent avec, et ils ne sont pas décoratifs : la
 * galerie affiche la forme réelle du fichier, et sans eux une image rattachée
 * s'afficherait « Dimensions inconnues » jusqu'au prochain rechargement de la
 * page. Ils viennent de la bibliothèque, qui les a constatés dans les octets —
 * jamais d'un navigateur, qui pourrait en dire autre chose.
 */
export interface PickedMedia extends MediaFactsView {
  readonly url: string;
  readonly name: string;
  /**
   * Le point focal posé à la médiathèque — `null` : personne ne s'est
   * prononcé. La vitrine le recopie au choix de l'image (L10 du plan de la
   * médiathèque, 2026-10-11) ; les fiches le relisent côté serveur.
   */
  readonly focal: FocalPoint | null;
}

/**
 * Assez pour un fonds de démarrage ; la recherche prend le relais ensuite.
 *
 * 🔴 « Prend le relais » est vrai depuis le 2026-09-23 SEULEMENT. La recherche
 * filtrait ce qui était chargé : l'image cent-unième était donc introuvable
 * quoi qu'on tape, et rien à l'écran ne le disait. Elle part au serveur.
 */
const PAGE_SIZE = 100;

/**
 * Dialogue **Choisir dans la médiathèque**.
 *
 * 🔴 C'est le renversement du modèle : jusqu'ici, une image entrait dans le
 * catalogue **par** une fiche, et la retrouver demandait de se souvenir de
 * quelle fiche la portait. On dépose et on tague à la source ; on attribue à
 * l'usage.
 *
 * 🔴 **Aucun dépôt ici, et c'est un choix de MÉTIER** (2026-09-23). Le panneau
 * a porté une zone de dépôt le temps d'un essai, pour épargner un aller-retour
 * à qui rédige une fiche. C'était compter en gestes : alimenter et taguer le
 * fonds est le travail de quelqu'un d'autre que rédiger une fiche, et un dépôt
 * offert ici aurait rempli la bibliothèque d'images **non taguées** — déposées
 * par qui n'a pas le vocabulaire en tête, et que personne ne retrouverait.
 * C'est exactement le trou que la médiathèque a été faite pour boucher.
 *
 * Le panneau ne fait donc que désigner, et c'est ce qui le rend sans risque :
 * renoncer ne laisse rien derrière.
 */
@Component({
  selector: 'app-library-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPanelHeaderComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldSearchComponent,
  ],
  templateUrl: './library-picker.html',
  styleUrl: './library-picker.scss',
})
export class LibraryPicker {
  /** Un grand dialogue centré (Hugo, 2026-11-09) : une grille d'images demande de la largeur. */
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'xl' };

  private readonly ref = inject<FoldPanelRef<readonly PickedMedia[]>>(FoldPanelRef);
  private readonly api = inject(MediaImagesApi);

  readonly data = input.required<LibraryPickerData>();

  protected readonly images = signal<readonly LibraryMediaView[]>([]);
  protected readonly loading = signal(true);
  protected readonly failure = signal<string | null>(null);
  protected readonly search = signal('');
  /**
   * Le curseur de la page suivante, `null` quand tout est lu.
   *
   * 🔴 Par curseur depuis le 2026-10-10 (plan L2) : plus aucun écran n'envoie
   * `offset`. Le sélecteur ne trie ni ne filtre au-delà de l'étiquette — il
   * désigne, il ne range pas le fonds.
   */
  private readonly next = signal<string | null>(null);
  protected readonly hasMore = computed(() => this.next() !== null);
  protected readonly loadingMore = signal(false);

  protected readonly searched = computed(() => this.search().trim() !== '');
  protected readonly subtitle = computed(() =>
    this.data().single === true
      ? 'Désignez une image.'
      : "Désignez une ou plusieurs images, dans l'ordre voulu.",
  );
  /** La dernière lecture lancée : une réponse plus ancienne n'écrit rien. */
  private generation = 0;

  /** Les URL retenues. Un `Set` serait plus juste, mais les signaux comparent
   *  par référence et un tableau relu suffit à cette échelle. */
  protected readonly picked = signal<readonly string[]>([]);
  /** Les images désignées, gardées : une recherche suivante les sort de la grille, pas du choix. */
  private readonly pickedImages = new Map<string, LibraryMediaView>();

  /** Une saisie posée : la recherche part au serveur. */
  protected async searchFor(term: string): Promise<void> {
    this.search.set(term);
    await this.research();
  }

  /**
   * Relit le fonds avec la recherche courante.
   *
   * 🔴 Une RELECTURE, et non un filtre : `shown` était un `computed` sur
   * `images()`, donc il ne cherchait que dans les cent premières. Ce qui
   * ressemblait à une recherche était un tri d'échantillon.
   *
   * ⚠️ La recherche vise l'ÉTIQUETTE, jamais le nom de fichier : personne ne
   * se souvient de `a3f9….png`, et c'est précisément pour ça que les
   * étiquettes et les tags existent.
   */
  protected async research(): Promise<void> {
    this.loading.set(true);
    this.failure.set(null);
    await this.load();
  }

  /** La page suivante, mise à la suite. Une recherche relancée repart du début. */
  protected async more(): Promise<void> {
    const after = this.next();
    if (after === null || this.loadingMore()) {
      return;
    }
    this.loadingMore.set(true);
    const search = this.search();
    try {
      const page = await this.api.page({ limit: PAGE_SIZE, q: search, after });
      if (search !== this.search()) {
        return;
      }
      this.images.update((current) => [...current, ...page.items]);
      this.next.set(page.next);
    } catch {
      this.failure.set("La suite de la médiathèque n'a pas pu être lue.");
    } finally {
      this.loadingMore.set(false);
    }
  }

  constructor() {
    void this.load();
  }

  protected label(image: LibraryMediaView): string {
    return image.name === '' ? (image.url.split('/').at(-1) ?? image.url) : image.name;
  }

  /** L'image à la taille de la tuile : un original pèse plusieurs Mo, et la grille en montre cent. */
  protected thumb(url: string): string {
    return sizedMedia(url, TILE_WIDTHS[0]);
  }

  protected isPicked(url: string): boolean {
    return this.picked().includes(url);
  }

  /** Cette image est-elle déjà portée ? */
  protected isAlready(url: string): boolean {
    return this.data().already.includes(url);
  }

  protected toggle(url: string): void {
    if (this.isAlready(url)) {
      return;
    }
    const image = this.images().find((candidate) => candidate.url === url);
    if (image !== undefined) {
      this.pickedImages.set(url, image);
    }
    this.picked.update((current) => {
      if (current.includes(url)) {
        return current.filter((kept) => kept !== url);
      }
      return this.data().single === true ? [url] : [...current, url];
    });
  }

  /**
   * Rend les images retenues **dans l'ordre où on les a désignées**.
   *
   * Pas dans l'ordre de la bibliothèque : celui qui choisit trois visuels pour
   * un porteur les choisit dans l'ordre où il veut les voir, et le lui
   * réordonner en douce l'obligerait à tout replacer ensuite.
   */
  protected confirm(): void {
    this.ref.close(
      this.picked().flatMap((url) => {
        const image = this.pickedImages.get(url);
        return image === undefined
          ? []
          : [
              {
                url,
                name: image.name,
                width: image.width,
                height: image.height,
                bytes: image.bytes,
                contentType: image.contentType,
                focal: image.focal,
              },
            ];
      }),
    );
  }

  /** Renoncer ne rend RIEN — distinct d'une sélection vide, qui n'existe pas
   *  puisque le bouton reste fermé tant que rien n'est retenu. */
  protected dismiss(): void {
    this.ref.close();
  }

  private async load(): Promise<void> {
    const generation = ++this.generation;
    try {
      const page = await this.api.page({ limit: PAGE_SIZE, q: this.search() });
      if (generation === this.generation) {
        this.images.set(page.items);
        this.next.set(page.next);
      }
    } catch {
      if (generation === this.generation) {
        this.failure.set("La médiathèque n'a pas pu être lue.");
      }
    } finally {
      if (generation === this.generation) {
        this.loading.set(false);
      }
    }
  }
}
