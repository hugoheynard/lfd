# Folie Event — la première page : la semaine et la billetterie

> 🟨 **Bâti sur `feat/folie-event-seating`** (2026-12-23), rien n'est déployé. Demandé par Hugo le même jour : « une page dashboard en
> première page, avec le calendrier de la semaine, des stats, remplissage, croissance,
> total de la billetterie », et les affiches pour reconnaître les soirées.

**La bande de tête** (demandée par Hugo le 2026-12-23) : la même que le Commercial, sombre et
pleine largeur. Elle porte la semaine, les flèches, puis quatre cartes : remplissage, billets
pris, encaissé, et les soirées avec la prochaine. Une place revendue compte une fois, à la date
de son dernier acheteur ; l'encaissé, lui, compte les deux achats, avant remboursement du
vendeur.

## 1. En simple

La page s'ouvre sur la semaine en cours, du lundi au dimanche, en calendrier : le jour et la
date en tête, l'heure au-dessus de l'affiche. On passe à la semaine d'avant ou d'après. La semaine
lue est toujours dans l'adresse (`?semaine=`), celle d'aujourd'hui comprise : un événement ouvert
d'ici, sa vente, son bilan ou son plan de table la gardent, et « La semaine » y ramène.

**La soirée phare** (demandée par Hugo le 2026-12-24), entre la bande de tête et le calendrier :
son affiche entière sur un fond à ses couleurs, quand, le compte à rebours, le remplissage. Elle se
choisit parmi les soirées ouvertes qui restent à vivre dans la semaine, dans cet ordre :

1. celle que l'équipe a **mise en avant**, sur la fiche de l'événement ; la plus proche s'il y en a
   plusieurs ;
2. **la soirée du jour**, la plus grande ; un petit cours n'en est pas une ;
3. **la plus grande** de la semaine, la plus proche à égalité.

Une semaine finie se juge sur toutes ses soirées. Rien d'ouvert, pas d'affiche. La mise en avant est
propre à chaque date : elle ne la détache pas de son événement récurrent, et une copie ne la reprend
pas. Le choix se fait à l'écran (`data/headliner.ts`), le serveur ne rend que le réglage.

**Au téléphone** (demandé par Hugo le 2026-12-24), la bande de tête tient en deux lignes : la semaine
entre ses flèches, puis trois chiffres et leur évolution. À son pied, une bascule d'un bord à
l'autre, gardée dans l'adresse (`?vue=semaine`) :

- **Focus** : la soirée phare en plein écran, son affiche entière sur ses propres couleurs ;
- **Semaine** : les jours défilent de côté, un par écran, en s'ouvrant sur aujourd'hui. Chacun dit son
  nombre d'événements et les empile, d'un bord à l'autre. Des traits, toujours au bas de l'écran,
  disent où l'on est et mènent à un jour : un geste, une journée.

L'en-tête de l'app y dit « FE », dans tout l'espace Folie Events.

**« Scanner »**, sur l'affiche et sur la carte d'une soirée du jour, jusqu'à sa fin, ouvre la porte sur
l'appareil qu'on tient, sans code à taper ([`plan-scan.md`](plan-scan.md)). Il demande le droit
d'écrire à la porte, et l'adresse de l'application de scan au build (`FOLIE_EVENT_DOOR_URL`) : vide,
pas de bouton. À côté, un raccourci mène au bilan.

**Ce que dit une carte**, en plus de son remplissage :

- **« Billets jusqu'au début » ou « jusqu'à la fin »** : le réglage « Billets en cours de route »
  (demandé par Hugo le 2026-12-24), sur l'événement ou sur l'événement récurrent que ses dates
  recopient. Décoché, par défaut, la vente s'arrête au début : on n'arrive pas au milieu d'un cours.
  Coché, on prend un billet jusqu'à la fin, dans la fenêtre de chaque tarif. La règle vit au programme
  (`salesEndAt`), et la vente, la page publique et la liste des soirées la lisent. La revente entre
  clients et les cessions s'arrêtent toujours au début.
- **« Complet »** : plus une place, ou **déclaré complet** sur la fiche de l'événement, même s'il en
  reste. Le public ne prend plus rien et la page publique le dit ; une place déjà dans un panier se
  paie ; l'équipe peut encore offrir ; la revente entre clients s'ouvre comme pour un plein. Propre à
  chaque date, il se retire.
- **« Terminé »** : la carte se voile de gris.
- **« Brouillon à publier »** : la carte se détache en orange, et un bandeau compte ceux de la semaine,
  pour qui a le droit de publier.

**Le calendrier donne la place aux jours qui en ont besoin** : un jour vide est étroit, et une séance
au moins trois fois plus petite que la plus grande de la semaine tient sur une ligne, avec une
vignette. Rien à régler : la taille se lit sur les places.

| Chiffre                     | Ce qu'il compte                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Remplissage**             | places prises sur places offertes, soirées publiées ou suspendues de la semaine, paniers en cours compris |
| **Billets pris**            | les billets émis pendant la semaine pour n'importe quelle date : payés, gratuits, invitations             |
| **Encaissé**                | les commandes payées pendant la semaine, avant remboursement                                              |
| **Total de la billetterie** | depuis toujours, **par société** : encaissé moins ce qui est réellement rendu                             |

**La croissance** compare les billets pris et l'encaissé à la semaine d'avant. La semaine en
cours n'est pas finie : elle se compare à la semaine d'avant **arrêtée à la même heure**. Un
mercredi midi face à sept jours pleins ferait croire à une chute. Une semaine finie se
compare entière ; une semaine à venir, à rien.

Un brouillon ou une soirée annulée se voit, mais ne compte pas dans le remplissage.

**Ce que le total ne déduit pas** : ce qui reste à rendre, et les commandes remboursées à la
main, dont le montant rendu n'est écrit nulle part. La page le dit à côté, comme le bilan.

**Le total de la billetterie est au journal des ventes** (demandé par Hugo le 2026-12-24), pour la
société qu'on y regarde. Il se lit sous le droit du programme : sans lui, le journal s'ouvre sans
total.

**La page « Événements »** montre les mêmes soirées par semaine, au-delà de la semaine en cours :
30 à la fois, la suite en défilant. Les finies ont leur onglet, « Terminés ». La recherche et les
filtres portent sur tous les événements, pas seulement sur ceux déjà affichés, et l'adresse les garde :
revenir d'une fiche les retrouve. Le serveur choisit la page (`GET /folie-event/admin/events/search`) :
un événement se range à sa prochaine séance, sinon à sa dernière, et le remplissage est le compte de
« La semaine ». Les brouillons restent dans une seule table, pour en cocher plusieurs d'un geste.

**La fiche d'un événement** a sa tête, avec le titre et l'état, au-dessus de six onglets : l'organisation (où, quand, à table ou non), la page publique, la billetterie,
les inscrits, le plan de table et la porte. Un onglet sans rien à montrer, faute de droit, de séance ou
de plan demandé, n'est pas là. Sans `?volet=` dans l'adresse, elle s'ouvre sur ce qu'on vient y faire :
l'organisation pour un brouillon, les inscrits une fois en ligne, la porte le jour même. Un onglet ouvert
reste en mémoire : une saisie en cours survit à l'aller-retour. Au téléphone, les onglets se replient en
icônes, et seul celui qui est ouvert garde son nom.

Une date créée par un événement récurrent le dit sous son état : **« Suit … »** tant qu'elle est à
venir, en brouillon et jamais modifiée à la main, donc réécrite avec lui ; sinon **« Détachée de … »**,
avec la raison.

## 2. La technique

Code : `apps/lfd-api/src/folie-event/ticketing/dashboard/` et, au back-office,
`folie-event/dashboard-page/`.

- **Deux lectures**, sous le droit du bilan, `folie_event_programme` :
  `GET /folie-event/admin/dashboard?day=` (un jour quelconque de la semaine ; absent :
  aujourd'hui) et `GET …/dashboard/totals`. Le total relit tout l'historique : l'écran ne le
  demande qu'une fois, changer de société ne le relit pas.
- **La semaine** va du lundi 0 h au lundi suivant 0 h, **à l'heure de Paris** ; un changement
  d'heure la fait de 167 ou 169 heures. « La même heure » est l'heure **affichée** à Paris,
  sept jours plus tôt ; celle qu'un passage à l'heure d'été a sautée vaut 168 heures.
- **Le total est celui du bilan** : la même requête par commande
  (`ticketing/report/infrastructure/event-report.sql.ts`), sur un événement ou groupée par
  société. Un seul calcul : ce qu'on change dans l'un change dans l'autre.
- **Les sociétés ne s'additionnent pas** dans le total : chacune a ses comptes. Les chiffres de
  la semaine, eux, couvrent toutes celles que la personne gère.
- **Un billet réémis** (report, cession) n'est pas un billet de plus : `reissued_from` nul.
  Un billet annulé depuis reste compté le jour où il a été pris.
- **Les soirées viennent du programme** par un canal, `WeekSessions` : une séance enlevée ou
  reportée n'y est plus, sa nouvelle date y est.
- **Le coût** : aucun index sur `paid_at` ni `issued_at`, donc chaque ouverture parcourt les
  billets et les commandes des sociétés gérées. À mesurer sur la production avant d'en
  ajouter.
