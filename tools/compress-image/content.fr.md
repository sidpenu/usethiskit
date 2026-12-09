---
source: 045fda6a5537
updated: 2026-12-08
steps:
  - title: Choisissez vos images
    text: Une ou plusieurs images, en JPG, PNG ou WebP. Sur un ordinateur, vous pouvez les déposer sur la page.
  - title: Déplacez le curseur
    text: Glissez de la meilleure qualité vers le fichier le plus léger. Les tailles suivent pendant que vous glissez, et chaque image affiche son gain.
  - title: Enregistrez le résultat
    text: Téléchargez-les une par une, ou toutes dans un seul fichier ZIP. Vos images d’origine ne changent pas.
goodToKnow:
  - Le nombre de pixels reste le même. Seule la précision avec laquelle chaque pixel est enregistré change.
  - Le gain affiché est le vrai. Chaque image est recréée quand le curseur bouge, et sa taille réelle est mesurée.
  - Une image qui ne deviendrait pas plus légère n’est pas proposée au téléchargement. Gardez alors l’originale.
  - Le résultat est enregistré en JPG, ou en WebP si vous le choisissez. WebP est plus léger à qualité égale, et tous les navigateurs actuels l’affichent.
  - En JPG, les parties transparentes d’un PNG deviennent blanches. Choisissez WebP pour les garder.
  - Safari ne sait pas créer de WebP. Il crée alors un PNG, souvent pas plus léger, et l’outil vous le dit.
  - Le résultat ne contient aucune information cachée, comme le lieu et l’heure d’une photo.
questions:
  - q: Mes images sont-elles envoyées en ligne ?
    a: Non. Elles sont allégées sur votre propre appareil, dans votre navigateur. UseThisKit ne les reçoit jamais. Vous pouvez le vérifier vous-même en activant le mode avion. L’outil continue de marcher.
  - q: Est-ce que je verrai la différence ?
    a: Dans le premier tiers du curseur, presque jamais. Au milieu, seulement en zoomant. Tout à droite, les zones lisses comme le ciel peuvent montrer des carrés.
  - q: Pourquoi mon PNG est-il devenu un JPG ?
    a: Un PNG enregistre chaque pixel exactement, ce qui rend les photos très lourdes. Le gain vient du fait de les enregistrer comme le fait JPG ou WebP. Pour un dessin ou une capture d’écran avec du texte net, un PNG est souvent déjà le meilleur choix.
  - q: Faut-il redimensionner ou compresser ?
    a: Les deux aident, et les gains s’additionnent. Redimensionnez d’abord si l’image a bien plus de pixels que nécessaire, puis compressez.
tested: Dans des tests de navigateur avec des images inventées, un JPG est sorti plus léger avec le même nombre de pixels, un point plus à droite du curseur a donné un fichier plus léger, le gain affiché correspondait au fichier enregistré, et deux images ont été enregistrées dans un seul ZIP. Pas testé avec des photos de vrais téléphones, donc les gains réels seront différents. L’aspect d’une image le long du curseur a seulement été jugé à l’œil, sans mesure.
---

## Pourquoi les images sont plus lourdes que nécessaire

Les appareils photo et les téléphones enregistrent les photos en haute qualité, pour ne rien perdre avant la retouche. Pour regarder une photo sur un écran, la plupart de cette précision ne se voit pas. Enregistrer les pixels un peu moins précisément retire l’essentiel du poids et presque rien de l’aspect.

## Ce que fait le curseur

Il règle la précision avec laquelle les pixels sont enregistrés. À gauche, la copie se distingue à peine de l’original. Vers la droite, on échange un peu de précision contre un fichier plus léger. L’outil crée la vraie copie là où se trouve le curseur, donc les tailles affichées sont celles que vous obtenez.

## Quand ça ne sert à rien

Une image déjà très compressée ne devient pas plus légère, et peut même grossir. L’outil vous le dit, et vous gardez votre originale.
