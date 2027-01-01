# Refonte du récap des factures

> 🟦 **Bâtie sur `dev`, pas encore en production.** Plan accepté par Hugo le 2027-01-01 ; ses cinq
> étapes sont faites.

# Partie 1 — En simple

La page **Finance › Récap des factures** montre un mois à la fois : ses chiffres en haut (pièces,
net, encaissé, impayé, répartition par moyen de paiement), puis ses pièces. « Tous les mois »
enchaîne les mois en une liste, pour chercher un client ou les impayés au-delà d'un seul.

Le cahier des charges est dans [`SPEC.md`](SPEC.md), les libellés dans [`TEXTES.md`](TEXTES.md), les
maquettes dans `maquette/`. **Là où ils contredisent le tableau ci-dessous, c'est lui qui vaut.**

| Sujet                   | Décidé par Hugo le 2027-01-01                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Période                 | Un mois, plus « Tous les mois » ; les chiffres du mois y sont masqués                                                  |
| Export comptable        | Inchangé : les pièces jamais exportées, sans mois ([`export-comptable-ve3.md`](../export-comptable-ve3.md))            |
| Annuler une déclaration | Un vrai retrait : la facture reprend son état calculé. Pas le geste « payée », qui l'emporterait sur un rejet bancaire |
| Totaux                  | Ceux du mois viennent du serveur ; ceux des lignes filtrées ou cochées sont des sommes de centimes servis              |
| Ligne de total          | Un pied de tableau ajouté à fold-ng 0.42.0 (`foldFootCell`)                                                            |

## Les étapes

1. ✅ **Structure et données** : chiffres et entités servis, période, tableau, total.
2. ✅ **Filtres et sélection** : une ligne, le lot, le n° de facture, « Effacer », la barre de sélection.
3. ✅ **Impayés** : menu « ⋯ », confirmation avec motif, retrait, historique. Une migration additive.
4. ✅ **Mobile** : cartes par jour, pastilles, panneau bas.
5. ✅ **Accessibilité** : clavier, focus, axe.

# Partie 2 — La technique

- `GET admin/accounting/invoice-recap?month=&legalEntityId=` rend en plus `entities` (les sociétés du
  mois, toutes) et `summary` (`invoice-recap-summary.ts`). Les deux sont facultatifs au contrat : une
  API d'avant ne les sert pas, et l'écran se passe du bloc chiffré. **L'API se déploie avant l'écran.**
- Les noms de PDF se numérotent sur le mois entier, toutes sociétés, **avant** le filtre d'entité :
  l'archive fait de même, et les deux doivent donner les mêmes noms.
- La somme des parts est le net. Les avoirs y sont négatifs : ils ont une ligne de légende, ni segment
  ni pourcentage.
- Une facture impayée puis créditée compte encore en impayé. L'encaissé peut donc passer sous zéro ; le
  pourcentage se tait alors.
- `RecapMonths` tient les mois lus, et ignore une réponse dépassée par un autre mois ou une autre entité.
- L'adresse porte `mois` (`AAAA-MM` ou `tous`), `entite` et les filtres. Un lien sans `mois` dont `du` et
  `au` tombent dans le même mois ouvre ce mois ; d'autres bornes ouvrent « Tous les mois ».
- Le mois par défaut est celui de Paris.

- Changer un filtre, le mois ou l'entité vide la sélection : on ne télécharge jamais une pièce qu'on ne
  voit plus. Changer de mois retire aussi les dates et le lot.
- Une pièce sans PDF ne se coche pas, sinon le zip entier serait refusé. « Tout sélectionner » et la
  sélection rapide (`recap-selection.ts`) la laissent de côté.
- La case « Tout sélectionner » et son menu sont dans la barre au-dessus des colonnes, et non dans
  l'en-tête comme le dit la spec : `fold-data-table` n'y accepte que du texte.

## Déclarer, retirer, dire payée

| La facture est                                  | Le menu « ⋯ » propose                |
| ----------------------------------------------- | ------------------------------------ |
| payée                                           | « Déclarer impayée… », avec un motif |
| impayée, déclarée                               | « Annuler la déclaration d'impayé »  |
| impayée, par rejet bancaire ou carte non réglée | « Déclarer payée »                   |
| acquittée par carte à la commande, ou un avoir  | rien                                 |

- `POST …/payment-declarations` prend `{ state, reason? }` : `unpaid` avec un motif
  (`bank_rejection`, `client_unreachable`, `delivery_dispute`, `other`), `paid`, ou `withdrawn`.
- Le registre reste en ajout seul. `declaredStateOf` dit la déclaration en vigueur : un retrait annule
  l'impayé qu'il suit, et ce qui précédait reprend effet. Un rejet bancaire n'est donc jamais masqué par
  un retrait ; il l'est par « Déclarer payée », et c'est voulu.
- Retirer sans impayé déclaré est refusé (409).
- **Au déploiement** : une API d'avant lit `withdrawn` comme « payée », et un écran d'avant l'affiche
  « Déclarée payée ». L'API et l'écran se déploient ensemble. Le retour arrière est dans
  `apps/lfd-api/prisma/rollback/20270106100000_le_motif_et_le_retrait_d_un_impaye.sql`.

## Au téléphone

- Sous 900 px (`RECAP_NARROW`), la même page change de mise en page : mêmes lectures, mêmes filtres,
  même sélection. Les cartes sont groupées par jour d'émission.
- Une pastille remplace tous les filtres, sauf la recherche. Un lot ou des dates venus d'un lien restent
  appliqués, et n'allument aucune pastille ; « Toutes » les retire.
- L'export et les ventes aux particuliers sont repliés : leurs alertes repousseraient la liste.
- Le bandeau sombre est celui de l'application : l'export n'y a pas d'icône, contrairement à la maquette.
- Renoncer à déclarer une facture impayée ramène à son détail.

## Accessibilité

Mesuré avec axe (WCAG 2.2 A et AA, et bonnes pratiques) le 2027-01-01, sur la page, la sélection, la
confirmation, l'historique et le panneau du téléphone.

- **Il reste deux défauts, dans fold-ng** : le texte d'un `fold-callout` d'alerte contraste à 4,4 au lieu
  de 4,5 (les pièces qui restent à exporter), et un panneau pose `role="dialog"` sur un `<aside>`, que
  la norme n'admet pas.
- Le focus revient au bouton « ⋯ », ou à la carte, quand le dernier panneau se ferme. Le menu le rend à
  son bouton **avant** d'agir : fold retient l'élément actif à l'ouverture du panneau.
- Pendant un geste, « ⋯ » porte `aria-busy` sans être désactivé : un bouton désactivé perd le focus.
- Ce qu'un filtre laisse est annoncé (`role="status"`).
- Une carte n'a pas d'`aria-label`, contrairement à la spec : son nom doit contenir son texte visible.
- Non fait : un essai avec un vrai lecteur d'écran.

## Le bug de la spec (§ 9)

« novembre 2026 » au-dessus de factures de décembre venait du sélecteur de la **barre d'export**, qui
proposait le mois précédent ; la liste, elle, partait du mois en cours. Ce sélecteur n'existe plus.
