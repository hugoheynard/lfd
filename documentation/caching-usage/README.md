# Les caches du système

> ✅ **Index du dossier, relu le 2026-11-05** (grand ménage). Tout ce qui
> garde une donnée pour ne pas la relire : ce qui est caché, où, combien de
> temps, et **qui le vide**. La porte d'entrée est
> [`carte-des-caches.md`](carte-des-caches.md) — chaque cache, les dernières
> mesures, et les **objectifs restants** de tout le dossier, priorisés.

# Partie 1 — Pourquoi on cache

La base de production (Prisma Postgres) est **facturée à l'opération**, et loin
de l'API. Chaque lecture évitée est de l'argent et du temps. Mais un cache qui
garde une donnée fausse, ou qui sert la réponse d'un client à un autre, est
pire que pas de cache. D'où trois règles qui valent pour tous :

- **celui qui écrit vide** le cache, après l'enregistrement en base ;
- **une durée courte** rattrape ce qui change sans que personne n'écrive ;
- **si le cache tombe, on relit la base** : aucun cache n'est sur le chemin de
  la disponibilité.

```mermaid
flowchart LR
  V["Navigateur"] --> CF["Bord Cloudflare<br/>Workers Cache"]
  CF --> W["Worker de l'API"]
  W --> API["API, en mémoire"]
  API --> DO["Objet des rayons pro"]
  API --> B[("Base")]
```

# Partie 2 — Les documents

| Document                                                                               | État                      | Sujet                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`carte-des-caches.md`](carte-des-caches.md)                                           | ✅ relu le 2026-11-05     | **la porte d'entrée** : objectifs restants priorisés, dernières mesures, chaque cache couche par couche (clé, durée, purge), comment le constater en production                                                             |
| [`le-rayon-en-cache.md`](le-rayon-en-cache.md)                                         | ✅ état 2026-11-05        | le rayon public au bord de Cloudflare, le rayon d'une société dans l'objet `ProShelves` : purge, durée, repli, interrupteur, surveillance                                                                                   |
| [`qui-est-le-client.md`](qui-est-le-client.md)                                         | ✅ état 2026-11-05        | le principal gardé en mémoire et relu sur une estampille posée par la base                                                                                                                                                  |
| [`dans-quel-espace-est-le-client.md`](dans-quel-espace-est-le-client.md)               | ✅ état 2026-11-05        | le contexte de lecture de la boutique, la brique `contextKeyed`, l'oubli à la déconnexion                                                                                                                                   |
| [`aucune-reponse-personnelle-en-cache.md`](aucune-reponse-personnelle-en-cache.md)     | ✅ état 2026-11-05        | rien de personnel dans un cache partagé : le middleware et la porte `lint:cache-control`                                                                                                                                    |
| [`le-cache-du-back-office.md`](le-cache-du-back-office.md)                             | ✅ état 2026-11-12        | le back-office relit peu : un numéro par sujet tenu par la base, un veilleur par onglet, l'objet partagé `DayVersions` (numéros et contenus du Catalogue et du PIM), l'onglet Cache de la santé                             |
| [`version-par-journee.md`](version-par-journee.md)                                     | ✅ état 2026-11-04        | ne relire que ce qui a bougé, un numéro par journée                                                                                                                                                                         |
| [`le-catalogue-en-memoire.md`](le-catalogue-en-memoire.md)                             | ✅ en production          | le catalogue en mémoire, un numéro par contexte tenu par la base ; les deux mémoires d'un prix (catalogue, règles)                                                                                                          |
| [`plan-l-estampille-generique.md`](plan-l-estampille-generique.md)                     | 📐 plan, 2026-12-05       | la primitive : une estampille par sujet tenue par la base, une brique `StampedCache`, une porte ; un nouveau sujet de cache en une ligne de migration ; contredit par `vitruve`                                             |
| [`les-lecteurs-du-staff.md`](les-lecteurs-du-staff.md)                                 | ✅ bâti + 🟡 suivi        | l’écoute des estampilles et le sujet `staff` poussé ; qui lit les tables du staff et la cloche, ce qui passe par la mémoire (la vérification des droits, les auteurs) et ce qui reste (la cloche, `/admin/me`, deux listes) |
| [`les-lecteurs-de-la-societe.md`](les-lecteurs-de-la-societe.md)                       | 🟡 suivi, 2026-12-05      | qui lit `companies`, qui passe par la mémoire, et ce qui débloquerait les autres ; les secondaires notés au fil de l'eau                                                                                                    |
| [`plan-la-societe-en-memoire.md`](plan-la-societe-en-memoire.md)                       | 📐 plan, 2026-12-05       | la société gardée en mémoire sous une estampille tenue par la base : `companies` est 16,7 % des requêtes SQL ; contredit par `vitruve`                                                                                      |
| [`plan-les-numeros-de-journee.md`](plan-les-numeros-de-journee.md)                     | 📐 plan, 2026-12-05       | les numéros de journée sans lecture : l'estampille générique verrouillerait les journaux ; un signal sans ligne est recommandé, décision de Hugo attendue                                                                   |
| [`plan-la-memoire-de-requete.md`](plan-la-memoire-de-requete.md)                       | 📐 plan, 2026-12-06       | la même question au même lecteur, lue une seule fois par requête : ~4 000 lectures par jour, dont la fiche commande (encaissement relu cinq fois)                                                                           |
| [`plan-le-catalogue-et-les-prix-pousses.md`](plan-le-catalogue-et-les-prix-pousses.md) | ⏸ plan arrêté, 2026-12-06 | les numéros du catalogue et l'estampille des prix poussés : deux bloquants de `vitruve` (confidentialité des articles réservés, verrou) ; décision de Hugo                                                                  |

Les petits restes : [`../todos/todo-cache-restes.md`](../todos/todo-cache-restes.md).
Ailleurs, à lire avec :
[`../pricing/moteur/optimisation-resolution-de-prix.md`](../pricing/moteur/optimisation-resolution-de-prix.md),
ce que coûte un prix et le cache des règles de prix.
