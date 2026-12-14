# Plan — la production continue, avec pause et reprise

> 📐 **Doc-first**, écrit le 2026-12-14. Rien n'est bâti ; les questions du § 5
> sont à trancher par Hugo avant le premier lot.
> Demande de la production, relayée par Hugo le 2026-12-14 : « un bouton
> arrêter la prod dans l'onglet prod manager ». Hugo : « il faut différencier
> maintenant un mode production continue, avec un pause / restart prod, et
> production avec arrêt (auto ou manuel) ».

## 1. En simple

Aujourd'hui, une journée de production a **un instant** : l'arrêt. Avant, les
commandes s'ajoutent ; à l'arrêt, le fournil fige ce qu'il produit, et tout ce
qui suit (colisage, bon de livraison, dossier du jour, tournées) part de là.
C'est le mode **avec arrêt**, automatique à l'heure limite ou manuel.

Le mode **continu** n'a pas cet instant : une commande du jour arrive au
fournil **dès qu'elle est passée**, et on la fabrique dans la foulée. Le seul
geste de l'atelier est **Pause** — « on ne prend plus rien de nouveau pour
l'instant » — puis **Reprendre**.

```mermaid
stateDiagram-v2
  direction LR
  state "Avec arrêt" as A {
    [*] --> Ouverte
    Ouverte --> Arretee: Arrêter / heure limite
    Arretee --> Ouverte: Rouvrir (gardes)
  }
  state "Continu" as C {
    [*] --> EnCours
    EnCours --> EnPause: Pause
    EnPause --> EnCours: Reprendre
  }
```

## 2. Ce qui existe (lu le 2026-12-14)

- **L'arrêt** (`apps/lfd-api/src/production/plan/application/commands/close-production-day.handler.ts`)
  fige sous le verrou de la journée les commandes, les réassorts et le compte
  à produire, en une version du plan (`closed` ou `auto_closed`,
  `plan-arrest-recording.ts:63-76`). Il publie `production.day_closed`, puis un
  `production.packing_list_drawn` par commande et un
  `production.resupply_list_drawn` par réassort servi par transfert
  (`:84-106`).
- **Qui écoute** : le dossier du jour part (`send-dossier-on-day-closed.handler.ts`) ;
  le commerce confirme les commandes et prévoit le bon de livraison
  (`lafoliecoffee/orders/application/handlers/on-production-day-closed.handler.ts`) ;
  la livraison apprend le plan arrêté (`delivery/application/handlers/learn-arrested-plan.handler.ts`) ;
  le colisage n'écoute pas `day_closed` mais les `packing_list_drawn`
  (`packing/application/handlers/on-packing-list-drawn.handler.ts`).
- **L'arrêt automatique** : passage toutes les 5 minutes
  (`apps/lfd-api/container/worker.ts`, `admin/production/auto-close`), à la plus
  tardive de l'heure limite générale et de celle du réassort
  (`plan-stop-rules.ts`). Sans heure limite, rien ne s'arrête seul.
- **Après l'arrêt** : le client est refusé (`ProductionPlanClosedError`) ;
  l'équipe passe « hors plan » (`offPlan`), et « Reprendre le tirage » l'ajoute.
- **Rouvrir** est refusé dès qu'une fournée, un colisage ou une tournée a
  commencé (`arret-du-plan.md`).
- **Aucune notion de pause.** Le seul voisin est le jour fermé
  (`production_closed_day`).
- **Une journée jamais arrêtée** : le colisage la refuse
  (`packing/domain/errors/packing-counter-errors.ts:13`), le dossier et le bon
  de livraison ne partent pas, l'alerte « plan non arrêté » sonne.

C'est le point dur : **tout l'aval attend l'arrêt**. Le mode continu ne peut
donc pas être « ne jamais arrêter » ; il doit dire à l'aval, commande par
commande, ce que l'arrêt lui dit en une fois.

## 3. La proposition

**Le continu, c'est un tirage par commande.** En mode continu, une commande du
jour passée pendant que la production est en cours est **tirée à la
passation** : elle entre au plan (une version, cause neuve
`drawn_on_intake`), et son `production.packing_list_drawn` part aussitôt —
le colisage la reçoit comme aujourd'hui, sans rien changer chez lui. C'est
le même fait que l'arrêt publie déjà par commande : seul le moment change.

- **Pause** : une commande passée pendant la pause est acceptée (ou refusée,
  Q2) mais **pas tirée** : elle attend, comme une commande « hors plan »
  aujourd'hui.
- **Reprendre** : tire d'un coup ce qui attend, dans l'ordre de passation.
- **La fin de la journée** reste un arrêt, automatique à l'heure limite :
  c'est lui qui envoie le dossier, confirme ce qui reste et prévient la
  livraison (`day_closed`). En continu, il n'a plus rien à tirer — tout l'est
  déjà — et ne fait plus que clore.

Le mode se règle pour le fournil (Réglages › Production), comme le mode
boutique / mode prod. Un changement de mode vaut à partir du jour suivant.

## 4. Les lots (esquisse, après le § 5)

- **C1 — le réglage** : `production_mode` (`with_stop` | `continuous`, défaut
  `with_stop` : rien ne change pour personne), migration additive, carte et
  fait de journal.
- **C2 — le tirage à la passation** : le commerce publie déjà la commande
  passée ; la production s'y abonne en `@DurableHandler`
  (`durable-cross-block`), tire sous le verrou de la journée, écrit la version
  et le `packing_list_drawn` dans la même transaction.
- **C3 — Pause / Reprendre** : l'état de la journée (`running` | `paused`),
  les deux gestes sous `production_count_stop`, le tirage de reprise ; boutons
  dans le Prod manager, à la place d'« Arrêter » en mode continu.
- **C4 — l'arrêt de fin de journée en continu** : ne tire plus, clôt ; le
  compte à produire reste la somme des tirages.

## 5. Questions pour Hugo

1. **Le nom** : « production continue » / « production avec arrêt » — ou
   « au fil de l'eau » ?
2. **Pendant la pause**, une commande client du jour : acceptée et mise en
   attente (proposé), ou refusée comme après un arrêt ?
3. **Une commande modifiée après son tirage** : nouvelle version (comme une
   révision après l'arrêt aujourd'hui, proposé), ou refusée ?
4. **Les réassorts** des boutiques en continu : tirés eux aussi à la
   demande, ou toujours figés à leur propre heure ?
5. **La fin de journée** : arrêt automatique à l'heure limite (proposé), ou un
   geste « Terminer la journée » ?
6. **Le bouton demandé par la production** : en mode avec arrêt, « Arrêter »
   existe déjà sur la page Prévisionnel du Prod manager. Faut-il seulement le
   rendre plus visible (en-tête du Prod manager), indépendamment de ce plan ?

## 6. Ce qui n'est pas vérifié

- Le fait que le commerce publie à la passation et qu'un abonné de la
  production pourrait lire (nom exact).
- Le handler de réouverture et le balayage des règlements avant l'arrêt.
- Si la livraison compose ses tournées toute seule à `day_closed` (sans
  effet aujourd'hui : les tournées ne sont pas utilisées).
