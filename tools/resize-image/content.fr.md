---
source: aa16b962f43d
updated: 2026-12-07
steps:
  - title: Choisissez vos images
    text: Une ou plusieurs images, en JPG, PNG ou WebP. Sur un ordinateur, vous pouvez les déposer sur la page.
  - title: Réglez la taille
    text: Tapez le côté le plus long en pixels, appuyez sur une taille courante, ou passez en pourcentage. Ou choisissez une taille dans la liste, comme une publication Instagram ou une miniature YouTube, et faites glisser le cadre sur la partie à garder.
  - title: Enregistrez le résultat
    text: Chaque image affiche sa taille avant et après. Téléchargez-les une par une, ou toutes dans un seul fichier ZIP.
goodToKnow:
  - Avec une taille libre, la forme de l’image est gardée. Elle n’est jamais étirée ni recadrée.
  - Avec une taille de la liste, la partie dans le cadre est gardée et enregistrée exactement à cette taille. Une image à la fois.
  - Les tailles de la liste ont été lues sur les pages d’aide d’Instagram, de Meta et de YouTube le 7 décembre 2026.
  - Une image n’est jamais agrandie. Une image déjà à la taille choisie, ou plus petite, est laissée telle quelle, et l’outil vous le dit.
  - Un JPG reste un JPG, un PNG reste un PNG, et les parties transparentes d’un PNG restent transparentes.
  - Une image WebP reste en WebP quand le navigateur sait en créer. Safari ne sait pas, et crée alors un PNG.
  - Le résultat ne contient aucune information cachée, comme le lieu et l’heure d’une photo.
  - Une photo prise téléphone droit ressort droite.
  - Les images de plus d’environ 16 millions de pixels sont d’abord ramenées sous ce seuil, car les téléphones ne savent pas dessiner plus grand.
questions:
  - q: Mes images sont-elles envoyées en ligne ?
    a: Non. Elles sont redimensionnées sur votre propre appareil, dans votre navigateur. UseThisKit ne les reçoit jamais. Vous pouvez le vérifier vous-même en activant le mode avion. L’outil continue de marcher.
  - q: Qu’est-ce qu’un pixel ?
    a: Une image est une grille de points de couleur, appelés pixels. Une photo de téléphone fait environ 4000 pixels de large. Un écran en affiche environ 1500 à 2500 en largeur.
  - q: Et si mon image est trop petite pour la taille choisie ?
    a: La partie dans le cadre est alors enregistrée à la taille qu’elle a, avec la bonne forme, et l’outil vous le dit. Il n’agrandit jamais une image, car cela la rend seulement floue.
  - q: Quelle taille choisir ?
    a: 1920 convient à un plein écran. 1080 aux réseaux sociaux et aux messages. 640 suffit pour une petite image dans un e-mail.
  - q: Pourquoi mon PNG redimensionné n’est-il pas beaucoup plus léger ?
    a: Un PNG enregistre chaque pixel exactement, il ne s’allège donc qu’avec le nombre de pixels. Pour les photos, Compresser une image donne des fichiers bien plus légers.
tested: Les tailles sont calculées par une arithmétique couverte de tests unitaires. Dans des tests de navigateur avec des images inventées, une image de 640 sur 400 réglée à un côté le plus long de 320 est sortie en 320 sur 200, la moitié en pourcentage a donné pareil, une image plus petite a gardé sa taille, et deux images ont été enregistrées dans un ZIP. Avec une taille de la liste, une image inventée de 3000 sur 3000 en quatre couleurs a donné un carré Instagram de 1080 sur 1080 avec seulement le coin où le cadre a été déplacé au clavier, une image HD de 1280 sur 720 du coin où il a été glissé, et un cadre avec trop peu de pixels a été enregistré en 600 sur 600 avec un avis clair. Pas testé avec de grandes photos de vrais téléphones, et les tailles n’ont pas été essayées en publiant sur Instagram ou YouTube.
---

## Pourquoi redimensionner une image

Une photo tout juste sortie du téléphone est bien plus grande que ce dont la plupart des usages ont besoin. Un formulaire avec une limite de taille la refuse, un e-mail avec dix photos ne part pas, et une page web qui l’affiche se charge lentement.

Moins de pixels, c’est le remède le plus simple. Une photo ramenée de 4000 à 1920 pixels de large a moins d’un quart des pixels, et à l’écran elle a le même aspect.

## Ce que fait cet outil

Vous réglez une taille, et chaque image ajoutée s’y adapte. Le côté le plus long prend la taille choisie et l’autre suit, rien n’est donc étiré.

## Les tailles de la liste

Choisissez une taille comme une publication Instagram, une Story, une miniature YouTube ou un écran Full HD, et un cadre de cette forme apparaît sur votre image. Faites-le glisser sur la partie voulue, et agrandissez-le ou réduisez-le par son coin ou avec le curseur. La partie dans le cadre est enregistrée exactement à cette taille.

D’où viennent les tailles, lues le 7 décembre 2026 :

- Instagram carré (1080 × 1080) et vertical (1080 × 1440) : [centre d’aide Instagram](https://help.instagram.com/1631821640426723), qui garde les photos jusqu’à 1080 de large, de 1,91:1 à 3:4.
- Story (1440 × 2560, 9:16) : [guide de Meta pour les Stories](https://www.facebook.com/business/ads-guide/image/instagram-story).
- Miniature YouTube (3840 × 2160, 16:9) : [aide YouTube](https://support.google.com/youtube/answer/72431).
- HD (1280 × 720) et Full HD (1920 × 1080) : [aide YouTube](https://support.google.com/youtube/answer/6375112).
