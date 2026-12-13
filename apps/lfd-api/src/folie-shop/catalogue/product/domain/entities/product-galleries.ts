import { DuplicateImageError, InvalidImageReferenceError } from "../errors/media-errors.js";

/** La galerie d'une couleur. */
interface ColourGallery {
  readonly colourId: string;
  readonly urls: readonly string[];
}

/** Une adresse d'image au-delà de laquelle ce n'en est plus une. */
const MAX_URL_LENGTH = 2048;

/** Une galerie rangée : la couleur qu'elle illustre (`null` : la générale) et ses images, dans l'ordre. */
export interface GalleryEntry {
  readonly colourId: string | null;
  readonly urls: readonly string[];
}

/**
 * **Les galeries d'un produit** (`plan-catalogue.md`, § 5.8) : une galerie
 * générale (ambiance, détails communs) et une galerie par couleur, chacune
 * ordonnée et sans doublon. Immuable : chaque geste rend de nouvelles galeries.
 *
 * Une image s'y désigne par son **URL** : c'est l'identité d'une image à la
 * médiathèque (le SHA-256 de son contenu), qui n'a pas d'autre identifiant.
 *
 * **La galerie d'une couleur retirée de l'axe reste rattachée** : elle n'est
 * plus montrée (la vue ne rend que les couleurs de l'axe), mais elle revient
 * telle quelle si la couleur revient, et ses images comptent toujours parmi
 * celles que le produit porte (la médiathèque ne les supprime pas sous lui).
 * Pour la vider, on la vide avant de retirer la couleur.
 */
export class ProductGalleries {
  // Des tableaux, pas une `Map` : l'instantané du produit se copie et se
  // compare comme une donnée (`structuredClone` dans les tests du domaine).
  private constructor(
    readonly general: readonly string[],
    private readonly byColour: readonly ColourGallery[],
  ) {}

  static readonly EMPTY = new ProductGalleries([], []);

  /** Relues telles que rangées ; une galerie de couleur vide n'existe pas. */
  static rehydrate(entries: readonly GalleryEntry[]): ProductGalleries {
    const general = entries.find((entry) => entry.colourId === null)?.urls ?? [];
    const byColour = entries.flatMap(({ colourId, urls }) =>
      colourId === null || urls.length === 0 ? [] : [{ colourId, urls: [...urls] }],
    );
    return new ProductGalleries([...general], byColour);
  }

  /** La galerie d'une couleur, vide si elle n'en a pas. */
  colour(colourId: string): readonly string[] {
    return this.byColour.find((gallery) => gallery.colourId === colourId)?.urls ?? [];
  }

  /** Toutes les galeries non vides, la générale d'abord, puis les couleurs — retirées comprises. */
  get entries(): readonly GalleryEntry[] {
    const general: GalleryEntry[] =
      this.general.length === 0 ? [] : [{ colourId: null, urls: this.general }];
    return [...general, ...this.byColour];
  }

  /** L'image paraît-elle dans une galerie du produit, couleurs retirées comprises ? */
  shows(url: string): boolean {
    return this.entries.some((entry) => entry.urls.includes(url));
  }

  /**
   * @throws {DuplicateImageError | InvalidImageReferenceError}
   * @returns `null` si la galerie générale est déjà celle-là.
   */
  withGeneral(urls: readonly string[]): ProductGalleries | null {
    const next = galleryOf(urls);
    return sameList(next, this.general) ? null : new ProductGalleries(next, this.byColour);
  }

  /**
   * Une liste vide retire la galerie de la couleur.
   *
   * @throws {DuplicateImageError | InvalidImageReferenceError}
   * @returns `null` si la galerie de cette couleur est déjà celle-là.
   */
  withColour(colourId: string, urls: readonly string[]): ProductGalleries | null {
    const next = galleryOf(urls);
    if (sameList(next, this.colour(colourId))) {
      return null;
    }
    const others = this.byColour.filter((gallery) => gallery.colourId !== colourId);
    const byColour = next.length === 0 ? others : [...others, { colourId, urls: next }];
    return new ProductGalleries(this.general, byColour);
  }

  /**
   * Met `to` À LA PLACE de `from` dans chaque galerie qui le montre (le
   * remplacement de la médiathèque) ; une galerie qui montrait déjà `to` ne
   * le garde qu'une fois, à la place de `from`.
   *
   * @returns `null` si aucune galerie ne montre `from`.
   */
  repointed(from: string, to: string): ProductGalleries | null {
    if (from === to || !this.shows(from)) {
      return null;
    }
    const byColour = this.byColour.map(({ colourId, urls }) => ({
      colourId,
      urls: swapped(urls, from, to),
    }));
    return new ProductGalleries(swapped(this.general, from, to), byColour);
  }
}

/** Une galerie saisie : des adresses lisibles, chacune une fois. */
function galleryOf(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  return urls.map((raw) => {
    const url = raw.trim();
    if (url.length === 0 || url.length > MAX_URL_LENGTH || /\s/u.test(url)) {
      throw new InvalidImageReferenceError();
    }
    if (seen.has(url)) {
      throw new DuplicateImageError(url);
    }
    seen.add(url);
    return url;
  });
}

function swapped(urls: readonly string[], from: string, to: string): readonly string[] {
  if (!urls.includes(from)) {
    return urls;
  }
  return urls.filter((url) => url !== to).map((url) => (url === from ? to : url));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => b[index] === value);
}
