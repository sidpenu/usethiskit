---
source: 2b36e1abfa9f
updated: 2026-12-07
steps:
  - title: Collez ou ouvrez votre JSON
    text: Collez-le dans la zone de gauche, déposez un fichier n’importe où sur la page, ou appuyez sur Ouvrir un fichier.
  - title: Choisissez Mettre en forme ou Compacter
    text: Mettre en forme répartit les données sur plusieurs lignes pour que vous puissiez les lire. Compacter retire tous les espaces pour que ce soit le plus léger possible.
  - title: Copiez ou téléchargez le résultat
    text: La zone de droite se met à jour pendant que vous tapez. Copiez-la, ou enregistrez-la dans un fichier.
goodToKnow:
  - Les nombres sont copiés caractère par caractère. Un identifiant comme 12345678901234567890 ressort exactement comme il est entré.
  - L’ordre des clés est gardé. Une clé présente deux fois dans un objet est gardée deux fois, et signalée.
  - Seuls les espaces et les retours à la ligne changent. Le texte, les échappements comme é et les écritures comme 1.0 ou 1E+2 restent tels quels.
  - Un JSON cassé est expliqué avec sa ligne et sa colonne, en mots simples.
  - Commentaires, guillemets simples, clés sans guillemets et virgule après la dernière entrée peuvent être corrigés d’un seul appui.
  - Un texte de plus de 1,5 Mo environ est traité quand vous appuyez sur Mettre en forme ou Compacter, pas à chaque touche.
questions:
  - q: Mon JSON est-il envoyé à un serveur ?
    a: Non. La mise en forme se fait sur votre propre appareil, dans votre navigateur. UseThisKit ne reçoit jamais ce que vous collez. Vous pouvez le vérifier vous-même en activant le mode avion. Le formateur continue de marcher.
  - q: Pourquoi d’autres formateurs changent-ils mes grands nombres ?
    a: La plupart lisent votre JSON sous forme de nombres JavaScript et le réécrivent. Un nombre JavaScript tient environ 15 à 17 chiffres, donc un identifiant plus long ou un montant précis est arrondi sans prévenir. UseThisKit ne convertit jamais un nombre. Il copie les chiffres que vous avez écrits.
  - q: Vérifie-t-il que mon JSON est valide ?
    a: Oui. Il suit strictement la norme JSON et vous donne la ligne et la colonne du premier problème. Il est vérifié avec les 318 fichiers du JSONTestSuite public.
  - q: Peut-il réparer un JSON cassé ?
    a: Il peut corriger les erreurs les plus courantes, comme les commentaires, les guillemets simples, les clés sans guillemets, True et None à la manière de Python, et une virgule après la dernière entrée. Il montre ce qu’il va changer avant que vous acceptiez. Il ne devine rien d’autre.
  - q: Est-ce sûr pour des clés d’API, des jetons et des données clients ?
    a: Les données sont traitées sur votre appareil et ne sont jamais envoyées. N’oubliez pas que ce que vous copiez reste dans votre presse-papiers, et qu’un fichier téléchargé est un fichier ordinaire sur votre appareil.
tested: Vérifié avec les 318 fichiers du JSONTestSuite public. Chaque fichier qui doit être accepté est accepté, chaque fichier qui doit être refusé est refusé, et aucun des autres ne provoque de plantage.
---

## Un formateur qui laisse vos données tranquilles

La plupart des gens utilisent un formateur JSON pour lire quelque chose : une réponse d’API, une ligne de journal, un fichier de réglages. La seule chose qu’un formateur ne doit jamais faire, c’est changer ce qu’il vous montre. Beaucoup le font, sans le dire.

La cause habituelle, ce sont les grands nombres. Un identifiant de base de données, un identifiant Twitter ou Discord, un montant dans la plus petite unité d’une monnaie ou une mesure précise peuvent avoir plus de chiffres qu’un nombre JavaScript ne peut en tenir. Un formateur qui lit le JSON en mémoire et le réécrit arrondit ces valeurs. `12345678901234567890` devient `12345678901234567000`, et rien ne vous le dit.

UseThisKit travaille sur le texte lui-même. Il parcourt votre JSON morceau par morceau, vérifie que chaque morceau est permis là où il se trouve, et copie chaque nombre et chaque texte exactement tel qu’il est écrit. Seuls les espaces et les retours à la ligne entre eux changent. Quand vos données contiennent des nombres que d’autres outils auraient arrondis, UseThisKit vous dit combien il en a gardé exacts.

## Quand le JSON est cassé

Vous obtenez la ligne, la colonne et une phrase simple, par exemple « Il y a une virgule avant ce } de fermeture ». Appuyez sur **Aller à la ligne** pour y sauter. Si le problème est l’un des plus courants, **Corriger pour moi** le répare et liste ce qui a changé.
