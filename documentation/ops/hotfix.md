# Hotfix — corriger la production sans attendre la CI

🟦 **Sur `dev` au 2026-12-26, jamais joué en production.** La commande et le
blocage n'existent sur `main` qu'après la prochaine promotion ; d'ici là, voir
[« Tant que la commande n'est pas promue »](#tant-que-la-commande-nest-pas-promue).

## En deux mots

Un hotfix part en production tout de suite. En échange, **`dev` ne peut plus être
promu vers `main`** tant que le sujet n'y a pas été repris proprement, avec un
test. Un hotfix ouvert ne bloque jamais un autre hotfix.

```mermaid
flowchart LR
    P["Production"] -->|"hotfix start"| B["branche hotfix/sujet"]
    B -->|"hotfix deploy"| T["tag hotfix-prod/sujet"]
    T -->|"sans CI"| P
    T -->|"bloque"| M["promotion dev vers main"]
    R["reprise dans dev, avec un test"] -->|"débloque"| M
```

## Ce qu'on gagne, ce qu'on perd

La CI de `dev` prend souvent une vingtaine de minutes. Sans elle, un front est en
ligne en 2 minutes environ, l'API en 10 (mesuré sur les déploiements du
2026-12-25).

**Aucun test ni aucune porte ne tourne.** Il reste le typecheck et le build pour
les fronts, le typecheck pour la passerelle, la construction de l'image pour
l'API, puis le contrôle que la nouvelle version répond, **après** la mise en
ligne.

## Les gestes

L'arbre de travail doit être propre : la commande change de branche.

```bash
pnpm tool hotfix start panier-vide
```

Corriger, committer, puis :

```bash
pnpm tool hotfix deploy
```

Elle montre les fichiers et les applications touchées, fait retaper le nom du
sujet, puis déploie et suit chaque application, l'API en premier. Pour n'en
déployer qu'une : `pnpm tool hotfix deploy boutique`.

**Contrôle** : la commande finit par « est en production ». Pour l'API, cela veut
dire que la nouvelle image répond ; pour un front, que la publication a réussi.

Revenir ensuite sur `dev` (`git switch dev`) et reprendre le sujet : la cause
plutôt que le symptôme, et un test qui échouait avant. Le message du commit porte
la ligne :

```
Hotfix-Repris: panier-vide
```

`pnpm tool hotfix status` dit ce qui reste à reprendre sur le `dev` publié.

## Ce qui est refusé, et pourquoi

| Refus                                                | Raison                                                                            |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| une migration dans le hotfix                         | elle ne s'annule pas ; elle passe par `dev` et sa CI                              |
| une branche qui oublie `main` ou un hotfix ouvert    | la déployer l'effacerait de la production ; `start` part du dernier hotfix ouvert |
| fusionner ou recopier le hotfix dans `dev` sans plus | c'est un report, pas une reprise                                                  |
| la ligne `Hotfix-Repris` sur un commit sans test     | rien n'empêcherait le défaut de revenir                                           |

La commande vérifie qu'un fichier de test est modifié, pas qu'il prouve la
correction : cela reste au relecteur.

## Les cas particuliers

- **Le déploiement échoue** : les applications suivantes ne partent pas, et
  `hotfix deploy` ne se rejoue pas (le sujet est « déjà parti »). Relancer
  l'application tombée avec la ligne affichée, attendre qu'elle soit verte, puis
  lancer de même chacune des suivantes :
  `gh workflow run <workflow> --ref hotfix-prod/<sujet>`. La commande donne
  aussi, si rien n'est arrivé en production, la ligne qui retire le tag. Retirer le tag
  d'un hotfix **en ligne** lève le blocage, et la promotion suivante efface le
  correctif.
- **Relancer un déploiement tant qu'un hotfix est ouvert** (une variable
  changée, par exemple) : `--ref main` est refusé, viser le dernier hotfix,
  `--ref hotfix-prod/<sujet>`.
- **La carte** (`deploy_lfd_route_planner`) et l'aperçu des textes sont hors du
  dispositif : ni cible, ni blocage.

## Tant que la commande n'est pas promue

Une branche partie de `main` ne porte pas encore `pnpm tool hotfix`. Le geste se
fait à la main, l'API avant les fronts :

```bash
git fetch origin && git switch -c hotfix/panier-vide origin/main
```

Corriger, committer, puis :

```bash
git push --no-verify -u origin hotfix/panier-vide
```

```bash
gh workflow run deploy_lfc_boutique.yml --ref hotfix/panier-vide
```

⚠️ Rien n'oblige alors à reprendre le sujet, et rien ne refuse une migration : la
promotion suivante efface le correctif s'il n'est pas dans `dev`.

## Comment c'est tenu

- La dette est le tag `hotfix-prod/<sujet>` sur `origin`, posé **avant** le
  déploiement. `main` ne bouge pas, l'avance rapide depuis `dev` reste possible.
- Le hook `.githooks/pre-push` refuse la promotion, et rappelle la dette à chaque
  push de `dev`.
- L'action `.github/actions/hotfix-repris` pose la même question dans les
  déploiements de l'API, de la passerelle, du back-office et de la boutique :
  `git push --no-verify` ne suffit pas à passer.
- Un lancement manuel saute l'attente de la CI (`workflow_dispatch`) ; c'est ce
  que la commande utilise.

Code : `dev-toolbox/hotfix/`, tests : `dev-toolbox/__tests__/hotfix.test.mjs`.
