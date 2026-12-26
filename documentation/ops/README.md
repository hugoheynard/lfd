# Ops — faire tourner LFC en production

Tout ce qui concerne le **déploiement, l'infrastructure et la sécurité d'accès**.
Le reste de `documentation/` décrit le métier ; ici on décrit la machine.

Depuis le 2026-09-18, les pipelines, la carte du déploiement et le build des
fronts vivent dans [`../ci-cd/`](../ci-cd) ; la table ci-dessous y renvoie.

## Par où entrer

| Doc                                                                            | Quand l'ouvrir                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`../ci-cd/architecture-deploiement.md`](../ci-cd/architecture-deploiement.md) | « Qu'est-ce qui tourne, et où ? » — la carte, le chemin d'une requête, les containers, les bases                                                                                                                       |
| [`../ci-cd/pipelines.md`](../ci-cd/pipelines.md)                               | « Pourquoi ça s'est déployé (ou pas) ? » — déclencheurs, ordre des étapes, aléas connus                                                                                                                                |
| [`base-de-production.md`](base-de-production.md)                               | « Comment l'API joint-elle sa base ? » — pooler, URL directe, pool `pg`, pas de retour à Accelerate                                                                                                                    |
| [`secrets-et-variables.md`](secrets-et-variables.md)                           | « Où vit cette valeur ? » — Secret ou Variable, qui la lit, laquelle doit résoudre                                                                                                                                     |
| [`securite-frontiere-de-confiance.md`](securite-frontiere-de-confiance.md)     | « Qu'est-ce qui nous protège vraiment ? » — les trois couches, dont une inerte                                                                                                                                         |
| [`runbook.md`](runbook.md)                                                     | « Comment je fais, et comment je sais que ça a marché ? » — les gestes et leurs contrôles                                                                                                                              |
| [`hotfix.md`](hotfix.md)                                                       | « La production est cassée, je ne peux pas attendre la CI »                                                                                                                                                            |
| [`mailer-resend.md`](mailer-resend.md)                                         | « Pourquoi l'e-mail n'est pas arrivé ? » — le domaine à vérifier, les 4 réglages, les contrôles                                                                                                                        |
| [`cloudflare-images.md`](cloudflare-images.md)                                 | « Les images sont-elles bien servies ? » — bucket `lfc-media`, domaine média (TLS 1.2), transformations mesurées, cache immuable, coût et la question ouverte au-delà de 5 000 transformations, gestes de vérification |
| [`utilisation-cloudflare.md`](utilisation-cloudflare.md)                       | « Combien consommons-nous chez Cloudflare, et contre quel plafond ? » — inventaire, quotas, ce qu'on mesure, ce qu'on pourrait mesurer                                                                                 |

Voir aussi, hors de ce dossier :
[`b2b/admin-app-ios-capacitor.md`](../b2b/admin-app-ios-capacitor.md) (l'admin en
app iPhone) et
[`ci-cd/architecture-deploiement.md`](../ci-cd/architecture-deploiement.md)
(la passerelle, ses invariants et son routage).

## Le résumé en dix lignes

- **Une seule porte d'entrée** : le Worker `lfd-gateway`. Les deux backends
  n'ont **aucune adresse publique** ; on les atteint par _service binding_.
- **Routage par préfixe de chemin** (`/api/lfd`), retiré avant
  transmission. Le jour où un domaine existera, on repassera aux sous-domaines
  sans toucher aux backends.
- **Containers ancrés en Europe de l'Ouest** (`lhr20`, Londres). Sans contrainte
  explicite, ils atterrissaient au Texas.
- **Le seul rate-limit qui fonctionne est le throttler NestJS.** Celui de l'edge
  Cloudflare est inerte — prouvé, ne pas re-diagnostiquer.
- **Une zone Cloudflare existe** (`lafoliecoffee.info`, prise le 2026-08-16
  pour le courrier) mais **rien ne passe encore par elle** : les Workers et les
  Pages restent sur `workers.dev` / `pages.dev`, donc toujours pas de WAF ni de
  règles de rate limiting. C'est le prochain levier structurant — et le
  prérequis, lui, est déjà payé.

## Les trois pièges qui reviennent

1. **Un déploiement vert ne prouve pas que la configuration a pris.** Les
   variables ne sont lues qu'au build, et la synchronisation de secrets saute
   silencieusement les valeurs vides. Contrôler dans le bundle servi, pas dans
   le tableau de bord.
2. **Une connexion Prisma est paresseuse.** Le démarrage n'ouvre aucune session :
   une base injoignable ou une chaîne de mauvaise forme ne se manifeste qu'à la
   première vraie requête.
3. **Mesurer trop tôt fait conclure à un échec.** Propagation des routes,
   démarrage à froid des containers : attendre avant de diagnostiquer.

## Ce qui reste ouvert

- **Chaque déploiement de l'API coupe le service** le temps que le conteneur
  neuf démarre (30 s d'habitude, 3 à 4 min le 2026-12-07) : plan
  [`plan-ecran-de-mise-a-jour.md`](plan-ecran-de-mise-a-jour.md) — « mise à
  jour en cours » distinct de « en panne ».
- `container/` **échappe à ESLint et Prettier** dans les deux backends.
- Le **parcours utilisateur complet**, connexion Auth0 comprise, n'a jamais été
  vérifié de bout en bout.
- **Faire servir la zone.** Le domaine est là ; aucune des sept choses
  déployées n'est derrière lui. Le premier usage prévu est le domaine média
  ([`cloudflare-images.md`](cloudflare-images.md)).
