import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { FoldLinkComponent, FoldPanelHostService } from 'fold-ng';

import {
  legalMentionLabels,
  legalMentionOrder,
  socialChannelLabels,
  type LegalMention,
} from '@lfd/contracts/content-values';

import { ClientContent } from '../client-content.service';
import { ClientCopyService, fill } from '../copy/client-copy.service';
import { LegalDocumentPanel } from '../legal-document-panel/legal-document-panel';
import { LEGAL_YEAR } from './legal-identity';
import { NewsletterSignup } from './newsletter-signup/newsletter-signup';

/**
 * Le pied de page de l'app — quatre colonnes et une barre légale.
 *
 * Il peint la MÊME teinte que la barre (`--fold-color-bg-header`) : c'est la
 * règle de région du handoff `navi 2`, et c'est ce qui fait qu'il ferme la page
 * au lieu d'y ajouter un bloc. Il passe sous toute la largeur, rail compris —
 * ce n'est pas une colonne de plus.
 *
 * La colonne « Commander » double la navigation **par intention** et non par
 * rubrique : « Retrait au Labo », « Coursier dans la station » ne sont pas les
 * entrées du menu, ce sont les façons dont on arrive à la même commande.
 *
 * Il n'existe **qu'au bureau**. Sur un téléphone, la navigation pleine page et
 * la carte contact couvrent les mêmes besoins sans imposer 300 px de
 * défilement mort.
 */
@Component({
  selector: 'app-client-foot',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldLinkComponent, NewsletterSignup, NgTemplateOutlet],
  templateUrl: './client-foot.html',
  styleUrl: './client-foot.scss',
})
export class ClientFoot {
  private readonly content = inject(ClientContent);
  private readonly panelHost = inject(FoldPanelHostService);

  /** Les textes, servis par l'API — le contenu de départ tant qu'elle n'a pas répondu. */
  protected readonly foot = this.content.footer;

  /** L'identité légale, saisie depuis le back-office. Ce qui est vide est OMIS. */
  protected readonly legal = this.content.identity;

  protected readonly year = LEGAL_YEAR;

  /** L'ordre des trois colonnes après la marque. */
  protected readonly columns = this.content.footerColumns;

  /** Une adresse hors de la boutique — elle s'ouvre à côté. */
  protected isExternal(href: string): boolean {
    return href.startsWith('http');
  }

  /** Le nom d'un lien qui ouvre un onglet : le mot, puis « nouvel onglet ». */
  protected newTab(label: string): string {
    return fill(this.t().nav.newTab, { name: label });
  }

  /**
   * Les réseaux enregistrés, avec le mot qui les nomme.
   *
   * C'étaient deux pastilles écrites en dur, Instagram et Facebook. Le nombre
   * de canaux bouge — il se lit dans la donnée. Le LIBELLÉ, lui, ne s'invente
   * pas ici : il vient du contrat, pour que le back-office et la vitrine
   * écrivent le même mot.
   */
  private readonly t = inject(ClientCopyService).t;

  /** Le nom de la barre des mentions, dans la langue de la boutique. */
  protected readonly mentionsLabel = computed(() => this.t().nav.legalMentions);

  /**
   * Chaque réseau s'ouvre dans un nouvel onglet, et son NOM le dit (RGAA 13.2,
   * lot A3) : le libellé visible en tête, « nouvel onglet » à la suite.
   */
  protected readonly socials = computed(() =>
    this.legal().socials.map((social) => {
      const label = socialChannelLabels[social.channel];
      return {
        channel: social.channel,
        url: social.url,
        label,
        name: fill(this.t().nav.newTab, { name: label }),
      };
    }),
  );

  /**
   * Les mentions d'immatriculation RENSEIGNÉES, dans l'ordre de la barre.
   *
   * Elles étaient absentes du code parce qu'on n'invente pas un numéro
   * d'immatriculation. Elles ne le sont plus : elles se saisissent, et la barre
   * les montre dès qu'elles existent. Ce qui reste vide ne laisse pas de trou —
   * une barre courte se lit, un tiret qui traîne se remarque.
   */
  protected readonly mentions = computed(() => {
    const id = this.legal();
    return [id.company, id.capital, id.siret, id.rcs, id.vat].filter((value) => value !== '');
  });

  /**
   * Les mentions à afficher, dans l'ordre du contrat, avec leur mot.
   *
   * L'ORDRE vient du vocabulaire et non de la base : c'est l'ordre d'une barre
   * légale, pas une préférence — et le laisser en donnée aurait rendu possible
   * une barre qui commence par « Cookies ».
   *
   * 🔴 Le mot vient du CONTRAT pour les cinq, TITRE du document compris. Il a
   * été celui du document pour les CGV, du temps où elles étaient la seule
   * mention vivante ; à cinq documents, nommer la barre par leurs titres
   * obligerait à charger les cinq d'avance pour peindre un pied de page que
   * personne n'a encore ouvert — ce qui ruine le chargement paresseux. Et c'est
   * juste sur le fond : **la barre nomme l'obligation, le dialogue porte le nom
   * que le document se donne** (tranché le 2026-09-13).
   */
  protected readonly shownMentions = computed<readonly LegalMention[]>(() => {
    const shown = this.content.legalMentions();
    return legalMentionOrder.filter((key) => shown[key]);
  });

  /** Le mot de la mention, dans la langue de la vitrine. */
  protected label(mention: LegalMention): string {
    return legalMentionLabels[this.content.locale()][mention];
  }

  /**
   * Ouvre le dialogue de CETTE mention. C'est CE geste qui déclenche la lecture
   * du document : le panneau appelle le service, qui ne charge qu'à la première
   * ouverture de la mention demandée.
   *
   * Les CGV ont leur dialogue : deux textes et un switch Particulier / Pro
   * derrière un seul lien (doc `legal/cgv-par-audience.md`, Partie 1).   *  Le même contenu vit à l'adresse `/cgv`.
   *
   * ⚠️ Chargé à la demande : le pied de page est dans le paquet initial, et
   * le switch avec ses deux textes le faisait passer au-dessus du budget
   * `cloudflare` (mesuré le 2026-10-15, +5 ko, 86 octets de trop).
   */
  protected openMention(mention: LegalMention): void {
    if (mention === 'salesTerms') {
      void import('../sales-terms-panel/sales-terms-panel').then(({ SalesTermsPanel }) =>
        this.panelHost.open(SalesTermsPanel),
      );
      return;
    }
    this.panelHost.open(LegalDocumentPanel, { data: mention });
  }
}
