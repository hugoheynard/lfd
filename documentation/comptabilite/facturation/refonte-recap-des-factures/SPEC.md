# Spécification : page « Récap des factures »

## 1. Objectif

Voir d'un coup d'œil ce qui a été facturé sur le mois pour une entité émettrice, comment c'est payé, et s'il y a des impayés ; retrouver une facture, la télécharger, la déclarer impayée. Une facture est tenue pour **payée sauf signal contraire** : rejet bancaire non résolu ou déclaration « impayée ». Chaque déclaration et chaque téléchargement s'inscrivent à l'historique ; rien n'est effacé.

Principes : sobre et lisible (une police, deux graisses, chiffres tabulaires, filets fins, un seul accent bleu marine), l'essentiel en haut, une action par endroit.

## 2. Structure (ordinateur, ≥ 900 px)

```
En-tête
├─ Titre « Récap des factures » + explication en deux lignes
└─ À droite : Entité [select] · ‹ Mois › · [Export comptable]
Bloc chiffré (carte)
├─ 4 chiffres : Pièces émises · Net TTC · Encaissé ou à l'échéance · Impayé
└─ Barre « Répartition du net par moyen de paiement » + légende (montant et %)
Carte liste
├─ Barre de filtres (une ligne)
├─ Barre de sélection (si au moins une facture cochée)
└─ Tableau + ligne de total
Dialog de confirmation « Déclarer … impayée ? »
Toast de retour
```

### En-tête

- Entité émettrice : select (aujourd'hui une seule valeur : CrazEATivity). À masquer s'il n'y a qu'une entité ? À trancher.
- Mois : stepper « ‹ décembre 2026 › », un mois à la fois. Changer de mois vide la sélection.
- « Export comptable » : télécharge l'export comptable du mois et de l'entité affichés ; inscrit à l'historique.

### Bloc chiffré (toujours calculé sur le mois entier, indépendant des filtres)

| Chiffre                  | Valeur                      | Sous-texte                                           |
| ------------------------ | --------------------------- | ---------------------------------------------------- |
| Pièces émises            | nombre de factures + avoirs | « 14 factures, 0 avoir »                             |
| Net TTC                  | factures − avoirs           | « factures moins avoirs »                            |
| Encaissé ou à l'échéance | net − impayé                | « 100 % du net » (part du net), en vert              |
| Impayé                   | somme des factures impayées | nombre de factures ; valeur grise à 0, rouge au-delà |

Barre de répartition : une barre empilée par moyen de paiement (Virement, Prélèvement SEPA, Prélèvement sans mandat, Carte bancaire ; Avoir s'il y en a), largeur proportionnelle au montant, 2 px d'écart entre segments. Légende : pastille de couleur, libellé, montant, pourcentage arrondi. La barre a un `aria-label` qui récapitule les pourcentages.

### Barre de filtres (filtrent le tableau, pas le bloc chiffré)

- Recherche : client, raison sociale ou n° de facture, insensible à la casse.
- Moyen de paiement : Tous, Prélèvement SEPA, Prélèvement sans mandat, Virement, Carte bancaire, Avoir.
- État : Tous, Payée, Impayée.
- Lot de prélèvement : Tous, un lot par lot existant sur le mois (ex. Lot PRL-261214-HM), Sans lot.
- Émise du / au : deux dates.
- « Effacer » apparaît dès qu'un filtre est actif.

### Tableau

Colonnes : case à cocher · Facture · Client · Émise le · Période · Paiement · Montant TTC · État · actions.

- **Facture** : n° en lien (ouvre la facture), type en petit (Facture / Avoir), bouton icône de téléchargement du PDF (`aria-label="Télécharger le PDF FA-…"`). Pas de retour à la ligne dans le n°.
- **Client** : enseigne en 600, raison sociale dessous en petit gris.
- **Période** : période facturée, « — » si aucune.
- **Paiement** : moyen de paiement ; si la facture est dans un lot, petite ligne « Lot PRL-261214-HM · 18 déc. » (échéance en infobulle).
- **Montant TTC** : aligné à droite, tabulaire.
- **État** : pastille « Payée » (vert) ou « Impayée » (rouge).
- **Actions** : bouton « ⋯ » qui ouvre un menu : Télécharger le PDF · Voir l'historique · Déclarer impayée… (en rouge) ou Annuler la déclaration d'impayé. **Plus de bouton « Déclarer impayée » visible sur chaque ligne.**
- Ligne de total (`tfoot`) : nombre de pièces et montant des lignes affichées.
- État vide : « Aucune facture avec ces filtres. »
- Pagination : garder le « Charger plus » existant si la liste est longue, le total reste celui de toutes les lignes filtrées (donné par le serveur).

### Sélection

- Case dans l'en-tête : coche / décoche toutes les lignes affichées.
- Petit bouton « ▾ » à côté : menu de sélection rapide (remplace l'ancien select « Cocher ») : Toutes les factures affichées · Sans lot de prélèvement · un item par lot (Lot PRL-261214-HM) · Aucune.
- Dès qu'une ligne est cochée : barre bleu marine au-dessus du tableau : « 3 factures sélectionnées » · montant total · [Télécharger les PDF] · Désélectionner.
- Le téléchargement groupé s'inscrit à l'historique et vide la sélection.

### Déclarer impayée

1. Menu « ⋯ » → « Déclarer impayée… ».
2. Dialog : titre « Déclarer FA-… impayée ? », rappel client et montant, phrase sur l'historique, select **Motif** (Rejet bancaire, Client injoignable, Litige sur la livraison, Autre — liste à aligner sur le serveur), boutons Annuler / Déclarer impayée (rouge).
3. Après confirmation : pastille « Impayée », bloc Impayé et Encaissé mis à jour, toast « FA-… déclarée impayée, inscrit à l'historique ».
4. Annulation possible depuis le même menu (« Annuler la déclaration d'impayé ») → toast « FA-… repasse en payée, inscrit à l'historique ».

## 3. Mobile (< 900 px)

Même page, même données, mise en page différente (voir `maquette/Mobile.dc.html`) :

- Barre sombre : menu, titre, icône d'export comptable.
- Bloc blanc : stepper de mois centré avec l'entité dessous ; « Net TTC » en grand (32 px) ; ligne « 14 factures · Impayé 0,00 € » (rouge si > 0) ; barre de répartition ; légende en 2 colonnes (libellé court + %).
- Recherche pleine largeur (police 16 px pour éviter le zoom iOS).
- Pastilles de filtre qui défilent horizontalement : Toutes · Prélèvement SEPA · Virement · Sans mandat · Carte · Impayées. Les filtres dates et lot ne sont pas proposés sur mobile.
- Ligne « 14 factures · 4 202,85 € » + bouton texte « Sélectionner » / « Terminé ».
- Liste groupée par date d'émission : en-tête de groupe « 15 déc. 2026 » + total du jour. Chaque facture est une carte pleine largeur (bouton, ≥ 64 px) : enseigne et montant sur la 1re ligne ; « n° 27 · Prélèvement SEPA » et pastille d'état sur la 2e.
- Toucher une carte → panneau bas (bottom sheet) : enseigne, raison sociale, état, montant en grand, détail (Facture, Émise le, Période, Paiement, Lot), puis actions pleine largeur : Télécharger le PDF · Voir l'historique · Déclarer impayée (rouge) ou Annuler la déclaration.
- « Déclarer impayée » remplace le contenu du panneau : motifs en gros boutons radio, bouton rouge pleine largeur, « Annuler » revient au détail.
- Mode sélection : cases à cocher sur les cartes ; barre fixe en bas « 3 sélectionnées · montant » + [Télécharger les PDF].

## 4. Données et appels serveur

Contrat proposé (à aligner sur l'existant) :

```http
GET  /finance/invoices?entity=…&month=2026-12&q=…&payment=…&state=…&lot=…&from=…&to=…&cursor=…
     → { items: [{ id, number, type, issuedAt, client: { name, legalName }, period, amountTtc,
                   paymentMethod, lot: { code, dueDate } | null, state: 'paid'|'unpaid' }],
         totals: { count, amountTtc }, nextCursor }
GET  /finance/invoices/summary?entity=…&month=…
     → { count, invoices, creditNotes, netTtc, paidTtc, unpaidTtc, unpaidCount,
         byPaymentMethod: [{ method, amountTtc }], lots: [{ code, dueDate }] }
POST /finance/invoices/{id}/unpaid        { reason }   → facture à jour
DELETE /finance/invoices/{id}/unpaid                   → facture à jour
POST /finance/invoices/pdf-bundle         { ids }      → fichier
GET  /finance/exports/accounting?entity=…&month=…      → fichier
```

- Le bloc chiffré vient de `summary` ; il ne dépend pas des filtres.
- Après une déclaration ou une annulation, recharger la ligne et le résumé.
- Synchroniser mois et filtres dans l'URL (`?month=2026-12&payment=sepa…`) pour pouvoir partager une vue.

## 5. Jetons (maquette → design system)

| Maquette                          | Usage                                                       |
| --------------------------------- | ----------------------------------------------------------- |
| `#111827`                         | texte                                                       |
| `#4b5563`                         | texte secondaire                                            |
| `#6b7280`                         | texte discret, libellés                                     |
| `#9ca3af`                         | valeur nulle (0,00 €)                                       |
| `#ffffff` / `#f6f7f9` / `#fafafa` | carte / fond de page / en-tête de tableau                   |
| `#e5e7eb` / `#f0f1f3` / `#d1d5db` | filets forts / filets de ligne / bordure de champ           |
| `#1e3a8a`                         | accent unique (liens, boutons, sélection, segment Virement) |
| `#eef2ff`                         | ligne sélectionnée                                          |
| `#166534` sur `#ecfdf3`           | Payée, part encaissée                                       |
| `#b42318` sur `#fef3f2`           | Impayée, actions destructives                               |
| `#4f6fd1`, `#9fb2ea`, `#c9a227`   | segments SEPA, sans mandat, carte                           |

Police Inter (ou celle du design system), graisses 400 et 600, chiffres tabulaires pour tous les montants et dates.

## 6. Accessibilité

- Tableau en `<table>` avec `th scope="col"`, total en `tfoot`.
- Boutons icône avec `aria-label` ; menus « ⋯ » fermables à Échap et au clic extérieur ; focus visible (contour 2 px accent).
- Dialog de confirmation : `role="dialog"`, focus piégé, retour du focus sur le bouton « ⋯ ».
- Couleur jamais seule : les états ont un libellé (Payée / Impayée).
- Mobile : cibles ≥ 44 px, cartes en `<button>` avec un `aria-label` « enseigne, montant, état ».

## 7. Hors périmètre

- Saisie ou modification de factures.
- Relance client automatique après un impayé (idée possible, à discuter).

## 8. Critères d'acceptation

- [ ] Le bloc chiffré affiche pièces, net TTC, encaissé, impayé et la répartition par moyen de paiement, pour le mois choisi.
- [ ] Les filtres tiennent sur une ligne au-dessus du tableau et n'affectent pas le bloc chiffré.
- [ ] « Déclarer impayée » n'est plus visible sur chaque ligne ; il est dans le menu « ⋯ » et passe par une confirmation avec motif.
- [ ] Une déclaration peut être annulée ; les deux actions s'inscrivent à l'historique.
- [ ] La sélection rapide (toutes, sans lot, par lot, aucune) remplace le select « Cocher » ; la barre de sélection montre nombre et montant.
- [ ] Le tableau se termine par une ligne de total.
- [ ] Sous 900 px : liste de cartes groupées par date, panneau bas pour les actions, pastilles de filtre.
- [ ] Le mois affiché correspond toujours aux factures listées (bug section 9).
- [ ] Aucune couleur en dur ; tous les montants viennent du serveur.

## 9. Bug constaté sur la page actuelle

Le 16 décembre 2026, le sélecteur de mois affichait « novembre 2026 » alors que la liste montrait des factures émises en décembre (FA-CRZ-2026-000016 à 000029). Soit le filtre de mois n'est pas appliqué, soit la valeur par défaut affichée n'est pas la bonne. À corriger avant ou avec la refonte.
