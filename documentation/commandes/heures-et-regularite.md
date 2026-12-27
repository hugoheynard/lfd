# Les heures de commande et la régularité

> État du code au 2026-12-27. Écran : Analytics › Heures et régularité
> (`/analytics/heures-et-regularite`), droit `b2b_growth:read`.

## En simple

Deux questions sur les clients pros :

1. **Quand commandent-ils ?** Une grille, un jour par ligne, une heure par
   colonne : plus la case est foncée, plus on y commande.
2. **Qui est régulier ?** Une liste, un score de 0 à 100 par client, ses jours
   et son heure habituels.

Trois filtres valent pour les deux : l'activité (une famille, ou un code NAF), la
période (3, 6 ou 12 mois), et qui a passé la commande.

**Le score** : on cherche les jours de la semaine qui résument le mieux ses
commandes, puis :

`rendez-vous tenus ÷ (rendez-vous attendus + commandes hors habitude)`

| Client                                                | Score                     |
| ----------------------------------------------------- | ------------------------- |
| Tous les mardis et vendredis                          | 100                       |
| Un mardi sur deux                                     | 50                        |
| Tous les mardis, puis il s'arrête                     | baisse chaque semaine     |
| Moins de quatre semaines, ou quatre jours de commande | aucun, pas assez de recul |

## Technique

- **Route** : `GET /admin/growth/order-rhythm?period=90|180|365&source=client|all`,
  avec `family=` ou `naf=`, pas les deux. Contrat `order-rhythm.ts`.
- **Une requête**, comptée en base par société, jour et heure de passation à
  Paris ; la grille, les filtres et les scores se calculent en mémoire
  (`growth/domain/rhythm/`).
- **Périmètre** : celui de l'[adoption](adoption-marketplace.md), sociétés
  seulement. Jamais les commandes nées d'un panier récurrent ou planifié : leur
  heure est celle de la machine.
- **Le score** (`regularity.ts`) se juge sur les jours de **passation**, de la
  première commande de la période jusqu'à hier. Deux commandes le même jour
  comptent pour un rendez-vous. Il faut 28 jours de recul et quatre jours de commande.
- **L'heure habituelle** est la médiane.
- **Limite** : un rythme plus lent que la semaine (tous les quinze jours, tous
  les mois) se lit comme une régularité faible.
- **Les familles** viennent de
  [`les-familles-d-activite.md`](les-familles-d-activite.md).
