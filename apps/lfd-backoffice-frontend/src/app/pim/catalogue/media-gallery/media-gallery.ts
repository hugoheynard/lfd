import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { TILE_WIDTHS, sizedMedia } from '@lfd/front-ops/media-source';
import { readLocalized, SOURCE_LOCALE, type Locale, type LocalizedText } from '@lfd/pim-contracts';

import { FoldBadgeComponent, FoldButtonIconComponent } from 'fold-ng';

import { formatGap, MEDIA_ROLE_FORMATS } from '../media-formats';
import { isPublishedMediaRole } from '../media-roles';

/**
 * Un visuel tel que la galerie l'affiche — le plus PETIT dénominateur des deux
 * porteurs. `alt` est facultatif parce qu'une fiche peut en manquer ; une
 * famille en a toujours un, le serveur le remplit avec l'URL.
 */
export interface GallerySlot {
  readonly url: string;
  readonly name: string;
  /**
   * Les usages du visuel chez son porteur — plusieurs depuis le 2026-10-18 :
   * une image paraît UNE fois, avec chacun en pastille. Absent = le porteur
   * n'en a pas la notion — une famille, dont aucun canal ne lit le rôle. Vide =
   * aucun usage coché : l'image ne s'enregistrera pas, et la tuile le dit.
   *
   * La galerie ne s'en sert que pour **montrer** : l'état existait en base et
   * ne se voyait nulle part, ce qui obligeait à ouvrir chaque panneau.
   */
  readonly roles?: readonly string[] | undefined;
  readonly alt?: LocalizedText | undefined;
  readonly width?: number | null;
  readonly height?: number | null;
  readonly bytes?: number | null;
  readonly contentType?: string | null;
}

/** Le plus grand diviseur commun — pour réduire un ratio à sa forme lisible. */
function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Le format, tel qu'on le nomme — « image/jpeg » est un type MIME, pas un mot. */
function formatOf(contentType: string): string {
  const subtype = contentType.split('/')[1] ?? contentType;
  return subtype.toUpperCase();
}

/** Le poids d'un fichier, en unités qu'un humain lit. */
function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${String(Math.round(bytes / 1024))} ko`
    : `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

/**
 * La galerie de visuels — **présentationnelle**, et rien d'autre.
 *
 * Elle vivait dans la section Visuels d'une fiche produit, soudée à son store.
 * Une FAMILLE en porte aussi désormais, et dupliquer soixante-quinze lignes de
 * gabarit aurait garanti que les deux divergent : un liseré corrigé d'un côté,
 * une pastille de format ajoutée de l'autre.
 *
 * Elle ne connaît donc ni fiche ni famille : on lui donne des tuiles, elle
 * signale les clics.
 *
 * 🔴 **Elle ne dépose plus rien depuis le 2026-09-23.** Elle portait la zone de
 * dépôt en dernière tuile, ce qui faisait entrer des octets par un porteur ;
 * ils entrent désormais par la médiathèque seule, et le sélecteur porte le
 * geste. La galerie ne montre donc que ce qui est RATTACHÉ — un état, pas une
 * entrée.
 */
@Component({
  selector: 'app-media-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldButtonIconComponent],
  templateUrl: './media-gallery.html',
  styleUrl: './media-gallery.scss',
})
export class MediaGallery {
  readonly slots = input.required<readonly GallerySlot[]>();
  /**
   * La langue dans laquelle on LIT les textes alternatifs.
   *
   * Facultative depuis le 2026-09-23 : les porteurs ne portent plus de texte,
   * et l'alternative vient de la bibliothèque. La galerie ne l'affiche que
   * quand on la lui donne.
   */
  readonly locale = input<Locale>(SOURCE_LOCALE);
  /** Les index dont la description est incomplète — ils portent le liseré. */
  readonly incomplete = input<readonly number[]>([]);

  readonly edit = output<number>();

  /** L'image à la taille de la tuile, jamais l'original. */
  protected thumb(url: string): string {
    return sizedMedia(url, TILE_WIDTHS[0]);
  }

  protected isIncomplete(index: number): boolean {
    return this.incomplete().includes(index);
  }

  /** Le libellé d'un usage, tel que la table des formats le nomme. */
  protected labelOf(role: string): string {
    return MEDIA_ROLE_FORMATS[role]?.label ?? role;
  }

  /** Le porteur a la notion d'usage, et aucun n'est coché. */
  protected isUnassigned(slot: GallerySlot): boolean {
    return slot.roles !== undefined && slot.roles.length === 0;
  }

  /**
   * Des usages, et AUCUN qu'un canal montre : l'image ne paraît nulle part.
   * Rôles absents = le porteur n'en a pas la notion (une famille) : rien à
   * dire, donc rien dit.
   */
  protected isUnpublished(slot: GallerySlot): boolean {
    const roles = slot.roles ?? [];
    return roles.length > 0 && !roles.some((role) => isPublishedMediaRole(role));
  }

  /**
   * L'image s'écarte du format qu'un de ses usages attend (cf. `media-formats.ts`).
   * Sans usage à format, dimensions inconnues : rien à dire.
   */
  protected hasFormatGap(slot: GallerySlot): boolean {
    return (slot.roles ?? []).some((role) => {
      const entry = MEDIA_ROLE_FORMATS[role];
      return entry !== undefined && formatGap(slot.width, slot.height, entry.format) !== null;
    });
  }

  /** L'alternative dans la langue lue — repli sur la source, jamais du vide. */
  protected altOf(slot: GallerySlot): string {
    return slot.alt === undefined ? '' : readLocalized(slot.alt, this.locale());
  }

  /**
   * La FORME du fichier, réduite — « 4:3 », « 16:9 », « 1:1 ».
   *
   * La vignette recadre pour que la galerie reste homogène : bon arbitrage pour
   * comparer des images, mais il cache la forme réelle du fichier. Rien à dire
   * d'une image non mesurée : une pastille vide vaudrait mieux que rien, une
   * pastille FAUSSE serait pire que les deux.
   */
  protected ratioOf(slot: GallerySlot): string | undefined {
    const { width, height } = slot;
    if (typeof width !== 'number' || typeof height !== 'number' || width <= 0 || height <= 0) {
      return undefined;
    }
    const divisor = gcd(width, height);
    const w = width / divisor;
    const h = height / divisor;
    // Réduit, un capteur donne parfois « 4288:2848 » : illisible, donc on
    // retombe sur une décimale plutôt qu'une fraction de recensement.
    return w <= 32 && h <= 32 ? `${String(w)}:${String(h)}` : `${(width / height).toFixed(2)}:1`;
  }

  /** Résolution, poids, format — ce qu'on a CONSTATÉ dans les octets au dépôt. */
  protected metaOf(slot: GallerySlot): string {
    const { width, height, bytes, contentType } = slot;
    if (typeof width !== 'number' || typeof height !== 'number') {
      return 'Dimensions inconnues';
    }
    const parts = [`${String(width)} × ${String(height)}`];
    if (typeof bytes === 'number') {
      parts.push(formatBytes(bytes));
    }
    if (typeof contentType === 'string' && contentType !== '') {
      parts.push(formatOf(contentType));
    }
    return parts.join(' · ');
  }
}
