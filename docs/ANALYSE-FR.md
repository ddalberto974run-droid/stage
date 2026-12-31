# Analyse de LivLiv Stage (fork personnel)

Ce document décrit l’architecture utile pour le **mode débat**, puis les changements faits dans ce fork pour un usage personnel entièrement gratuit. Le code de référence est LivLiv Stage 1.1.2.

## Vue d’ensemble

L’application web vit dans `stage/`. L’enveloppe Electron est dans `desktop/` et sert le même build (`livliv-stage://app`). Le plateau n’est **pas** une scène 3D unique : c’est un canevas 2D (`Scene`, `stage/src/scene.ts`) de taille fixe (1920×1080, 1080×1920, etc.). Chaque personnage est une boîte `(x, y, w, h)` qui contient son propre lecteur (VRM, LivLiv, PNGTuber) via Three.js / `@livliv-dev/player`.

Deux modes d’affichage :

- **edit** : placement, poignées, panneaux.
- **show** : l’image telle qu’elle sort (enregistrement, fenêtre de sortie OBS, webcam).

La fenêtre `?output=1` (`Output.tsx`) réutilise le même `Stage` en mode show. L’enregistrement ne filme pas l’écran : `tape.ts` note poses, scènes et conversation, puis `render.ts` redessine chaque image à 30 i/s.

## Placement des personnages

`arrange()` (`stage/src/arrange.ts`) est la fonction pure qui « range » le plateau :

- **Paysage** : une rangée, de gauche à droite, pieds sur le bord bas. Hauteur 78 % (1–2 pers.), 72 % (3), 62 % (plus).
- **Portrait** : jusqu’à trois rangées, les rangs arrière plus hauts, un peu plus petits, dessinés derrière.

Elle est appelée par « 自动排好角色 », au changement de format, et quand un nouveau personnage serait trop serré (`crowded()`). Les bulles de sous-titres suivent leur personnage.

Les modèles font toujours face à la caméra. Le seul « retournement » est `mirror` (CSS `scaleX(-1)`). Le regard (`gaze: 'people'`) tourne les yeux / la tête vers celui qui parle (`sessions/performance.ts` → `looks()`, `actors.faceOf()`).

**Point d’accroche layout** : `arrange.ts`, puis les appels dans `Inspector.tsx`, `scene.ts` (`addCharacter`, changement de format).

## Caméra

Il n’y a pas de caméra 3D de plateau. Le cadrage actuel est :

1. le zoom d’édition (`Stage.tsx`, `fit` / pourcentages) — n’entre pas dans la sortie ;
2. le cadrage **interne** de chaque personnage (`tuning.view` : zoom, x, y, plan taille / genoux / entier) ;
3. le recadrage 9:16 affiché seulement comme guide en 16:9.

Pour un débat filmé, le suivi du locuteur est donc un **recadrage 2D du canevas de sortie** (même rapport que le plateau), appliqué :

- à l’écran (`Stage.tsx`, y compris la fenêtre de sortie) ;
- à `paintScene()` / `render.ts` / `scenePicture.ts`, pour que l’enregistrement et « 存成图片 » montrent le même cadre.

**Point d’accroche caméra** : envelopper le contenu de `.stage`, et appliquer la même transformation dans `paintScene`.

## Qui parle, tours de parole, lèvres

La conversation est un magasin unique (`sessions/state.ts`) :

| Champ | Sens |
|---|---|
| `speaking` | la réplique en cours (`Line.who` = id du personnage) |
| `thinking` | celui qui prépare sa phrase |
| `waiting` | c’est à vous, en tant que ce personnage |

Le déroulé d’une réplique (`sessions/performance.ts` `deliver`) :

1. le locuteur regarde son interlocuteur, les autres se tournent vers lui ;
2. `set({ speaking: line })` — c’est le signal lu par les sous-titres, la barre des acteurs, l’enregistrement ;
3. `Actor.perform()` joue la voix ; les lèvres suivent le niveau audio (`LipSync`) ;
4. `Actor.speaking` est vrai tant qu’une utterance ou une voix live dépasse le seuil ;
5. `tellSpeech()` prévient le pont Neuro ;
6. `speaking` repasse à `null`.

L’ordre des tours (`sessions/order.ts`) : libre, de gauche à droite, ou animateur. Le mode débat **ne change pas** cet ordre : il ne fait que filmer.

Les sous-titres (`Stage.tsx` `SubtitleView`, `paint.subtitleAt`) s’affichent pendant la réplique et `linger` secondes après. L’enregistrement recopie `speaking` dans `take.convs`.

**Point d’accroche « qui parle »** : `conversation().speaking?.who`, avec repli sur `Actor.speaking` (micro, appel temps réel). Un temps de maintien évite de couper sur une syllabe trop courte.

## Enregistrement

1. `recording.ts` / `rec.start` : vérifie les codecs, lance `tape.record`.
2. `tape.ts` : poses par image, scène à chaque changement, conversation à chaque changement, sons.
3. Les silences entre répliques d’une conversation peuvent être coupés (`cuts`), sauf micro.
4. `render.ts` `renderTake` : redessine, mixe, encode H.264 + AAC (MediaBunny / WebCodecs), écrit un MP4.

Dans ce fork, une prise n’a **pas de durée maximale** : elle s’arrête quand vous l’arrêtez, ou si le navigateur manque de mémoire. **Aucun** filigrane Stage n’est ajouté. Sur le site officiel d’origine, le forfait imposait 30 s + marque LivLiv (gratuit) ou 5 min sans marque (membre).

## Réglages

- Panneau droit, rien de sélectionné : **舞台设置** (`Inspector.tsx` `SceneSettings`) — format, fond, rangement, guides.
- **设置 → 通用** (`GeneralPanel.tsx`) : langue, qualité, étiquette IA.
- **设置 → 连接** : modèle de texte et voix.

Les libellés passent par `tr()` et les langues de `locales/messages.ts` : chinois simplifié, chinois traditionnel, anglais, japonais, et **français**. Ce fork ouvre l’interface en français. Les autres langues restent choisibles dans Réglages → Général. La langue du dialogue propose aussi le français, pour que les personnages répondent en français.

## Mode débat (ce fork)

Deux modules séparés, nourris par les **événements réels de lecture** (`speechEvents.ts` : début et fin de la voix ou du sous-titre joué) :

- **Speech director** (`speechDirector.ts`) : un seul décideur, un seul locuteur. En mode débat il remplace l’ordre libre / tour / animateur. Priorité : 1) choix de l’utilisateur, 2) personnage nommé, 3) demande de parole (`askFloor`), 4) nom cité dans la dernière réplique, 5) invitation du plus silencieux. Quotas sur le temps **joué** : cible 15–25 s, maximum 45 s (la réplique est coupée), au plus 2 tours de suite, fenêtre d’équité 5 min, invitation après 5 tours sans parole. Passer son tour reste possible (silence). La pré-génération de la réplique suivante ne part que si le contexte est stable, et reste annulable (`dropAhead`).
- **Camera director** (`cameraDirector.ts`) : quatre plans — WIDE, CLOSE sur la voix en cours, REACTION sur l’interlocuteur, DUO pour un vrai aller-retour. Défauts : maintien 2 s, fondu 600 ms, retour au plan large après 1,5 s de silence. Les regards respectent la règle des 180° (gauche regarde à droite, droite à gauche). Contrôle manuel (auto / large / près / duo) et relâchement.

Réglages **par scène** (`scene.debate`), désactivés par défaut, dans le panneau scène et dans Réglages → Général. L’arc place 2 à ~8 personnages, en 16:9 et 9:16. La sortie et l’enregistrement rejouent le même camera director.

### Tables de conversation

Plusieurs tables peuvent parler en même temps sur le même plateau. Chaque table a un nom, un sujet et des membres. Une seule table se comporte comme le débat. Quand vous regardez, seule la table suivie est à plein volume ; les autres murmurent ou se mettent en pause. Les puces en bas de scène, et les touches `[` `]`, changent de table. La caméra cadre la table suivie. En votre absence, chaque table garde un journal horodaté ; au retour, un résumé et une relecture.

### Français

- Locale `fr` complète, sélectionnable, **langue par défaut** de ce fork.
- Option **Français** dans la langue du dialogue.
- Voix système : une voix `fr-*` est choisie pour un texte français, ou quand le dialogue est en français, au lieu de traiter tout texte latin comme de l’anglais.
- Voicebox reçoit `fr` dans les mêmes cas.
- La démo à trois personnages a des sous-titres français. Les voix préenregistrées de cette démo restent celles de la piste anglaise, faute d’enregistrement français.

### Suite possible

- Marqueur modèle « je demande la parole » branché sur `askFloor`.
- Plan REACTION déclenché aussi par les réactions d’écoute déjà calculées (`listeners`), pas seulement par le nom adressé.
- Quotas de durée cible (15–25 s) transmis au prompt, au-delà du plafond dur de 45 s.

## Fork personnel : plus de péage LivLiv

Ce dépôt est un fork d’usage personnel. Les mécanismes de facturation du service livliv.ai sont désactivés. **LICENSE, NOTICE, TRADEMARKS et les crédits restent intacts.** Les filigranes éventuellement **cuits dans les assets** des personnages tiers ne sont pas touchés (ce code ne les enlève pas).

| Avant | Dans ce fork |
|---|---|
| Sur livliv.ai/stage : enregistrement 30 s + marque LivLiv (gratuit), 5 min sans marque (membre) | **Sans limite de durée** et **sans** marque ajoutée par Stage (`takeLimit`, `markShown`, `paintMark`) |
| `features.points` vrai sur le site et l’app bureau : interrupteur « 用 livliv.ai », voix et texte facturés en points | `points` toujours faux : pas de points, pas d’invite à se connecter pour utiliser **ses** VRM / voix / clés |
| Défaut du texte : livliv.ai si session présente | Défaut : modèle **à soi** (Ollama en suggestion, LM Studio via « 其他 », ou toute API compatible OpenAI) |
| Import d’un personnage cloud manquant : « connectez-vous » | Message neutre ; l’import de fichiers locaux n’a jamais exigé de compte |
| Onglet compte / recherche « 用 livliv.ai » | Masqués tant que les points sont coupés |

Restent disponibles, sans obligation : la démo locale, les clés personnelles, Ollama / LM Studio, Voicebox sur le bureau, Kokoro, les voix système.

La démo française (deux ou trois personnages) dit ses répliques en français. Il n’y a pas de fichiers audio français préenregistrés : la voix est la lecture système gratuite, choisie en français quand une voix `fr-*` est disponible. Les démos chinoise, anglaise et japonaise gardent leurs enregistrements. La lecture système ne s’enregistre pas dans le MP4 : pour une vidéo avec voix, branchez une voix API ou Voicebox.

Les discussions, le direct et l’appel temps réel ont un réglage **Sans limite** (durée et nombre de générations à 0). Les plafonds techniques qui restent (taille d’un fichier de personnage, nombre de contextes WebGL du navigateur, effet sonore de 30 s) ne sont pas des péages. L’étiquette optionnelle « AI 主播 » n’est pas un péage : c’est un marquage de transparence, toujours réglable.

Les mentions de copyright LivLiv dans À propos, NOTICE et LICENSE ne sont pas des filigranes d’enregistrement : elles restent.
