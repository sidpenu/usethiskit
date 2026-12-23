---
source: e1c0b7e946ac
updated: 2026-12-23
steps:
  - title: Choisissez un PDF
    text: Ouvrez le document. Sur un ordinateur, vous pouvez le déposer sur la page. Pour en traiter plusieurs à la fois, choisissez-les ou déposez-les ensemble, ou appuyez sur Ajouter des PDF.
  - title: Choisissez à quel point le réduire
    text: Faites glisser de la meilleure qualité vers le fichier le plus léger. Pendant que vous glissez, vous voyez une estimation de la nouvelle taille. Quand vous relâchez, la copie est faite et sa taille exacte et le gain sont affichés.
  - title: Enregistrez la copie plus légère
    text: Regardez l’aperçu des pages compressées, et comparez avec l’original si vous voulez. Quand cela vous convient, téléchargez ou partagez la copie. Votre PDF d’origine ne change pas.
goodToKnow:
  - Plusieurs PDF peuvent être allégés à la fois. Un seul curseur les règle tous, chaque fichier affiche sa nouvelle taille, et Tout télécharger les enregistre dans un ZIP. Un PDF qui ne deviendrait pas au moins 2 % plus léger n’est pas mis dans le ZIP, et sa ligne vous dit de garder l’original.
  - Avant le téléchargement, un aperçu montre chaque page telle qu’elle est dans la copie compressée. Un appui passe à l’original, pour comparer.
  - Le texte et les dessins restent exactement aussi nets à chaque réglage. Seules les images peuvent perdre en qualité.
  - Tout à gauche, le curseur garde chaque image telle quelle. Rien n’y est perdu. Le dessin des pages est quand même réécrit de façon plus compacte, ce qui peut beaucoup alléger les fichiers de certains logiciels de mise en page et d’impression.
  - Les images sont réduites selon la taille à laquelle elles sont imprimées sur la page. Une grande photo affichée comme un petit timbre est bien plus réduite qu’une photo qui remplit la page.
  - Une taille qui commence par « Environ » est une estimation, tirée de quelques points mesurés en arrière-plan. La taille sans « Environ » est la taille réelle de la copie que vous téléchargez.
  - Un document scanné n’est fait que d’images, il se réduit donc le plus, et ses lettres deviennent un peu plus douces vers la droite du curseur.
  - Un PDF surtout fait de texte se réduit souvent beaucoup rien qu’avec la position tout à gauche, sans rien perdre.
  - Si une image ne devenait pas plus petite, elle est laissée exactement telle quelle. Les petites images et les dessins simples sont souvent réenregistrés sans aucune perte.
  - Une image avec des parties transparentes est réduite en même temps que la partie qui la rend transparente, pour que les deux restent alignées.
  - Les scans en noir et blanc sont laissés tels quels. Cet outil n’a aucun moyen de les enregistrer de façon plus compacte.
  - Les polices du fichier sont réduites aux lettres qu’il utilise. Dans un fichier avec un formulaire, elles restent entières, car un champ peut avoir besoin de lettres que personne n’a encore tapées.
  - Les notes, liens, contenu des formulaires et signets sont gardés.
  - La copie est rouverte et vérifiée. Elle doit avoir les mêmes pages avec le même texte, et chaque page est dessinée et comparée à l’original : hors des images rien ne doit changer, et les images ne peuvent changer que légèrement. Sinon aucun fichier n’est créé.
  - La copie enregistrée n’a pas de mot de passe, même si l’original en avait un.
questions:
  - q: Mon PDF est-il envoyé en ligne ?
    a: Non. Il est réduit sur votre propre appareil, dans votre navigateur. UseThisKit ne le reçoit jamais. Vous pouvez le vérifier vous-même en activant le mode avion. L’outil continue de marcher.
  - q: De combien sera-t-il réduit ?
    a: Cela dépend de son contenu. Un scan fait avec un téléphone peut tomber à un cinquième ou moins. Un rapport déjà bien rangé peut à peine changer. L’outil montre la taille avant et après, où que vous placiez le curseur. Quand aucun réglage n’aide, il retire le curseur et explique pourquoi.
  - q: Où placer le curseur ?
    a: Commencez au milieu et regardez la taille. Si le fichier dépasse encore la limite qu’on vous a donnée, allez vers la droite. Utilisez la position tout à gauche pour tout ce dont aucune image ne doit être touchée.
  - q: Puis-je voir le résultat avant de le télécharger ?
    a: Oui. Sous la taille, l’outil montre les pages de la copie compressée. Appuyez sur Original pour voir la même page avant compression, et passez d’une page à l’autre avec Suivante et Précédente.
  - q: Puis-je annuler ?
    a: Votre fichier d’origine ne change pas, alors gardez-le. Une image réduite dans la copie ne peut pas redevenir nette à partir de la copie.
tested: Vérifié avec des PDF de test inventés, et avec un document réel, seulement ses tailles. Sur les fichiers inventés, une grande photo dessinée en petit a été enregistrée avec les points par pouce que demande le curseur, une photo dessinée deux fois a gardé les points de sa plus grande utilisation, une image avec des parties transparentes a été réduite avec son masque et restait alignée, de minuscules images ont été réenregistrées sans perte, une police entièrement intégrée a été réduite avec chaque page dessinée exactement pareil, un fichier avec un formulaire a gardé sa police entière, les scans en noir et blanc ont été laissés tels quels, et les notes, liens, contenus de formulaires et signets ont été conservés. Le document réel, 8 pages de 2,23 Mo dessinées surtout avec des formes, est sorti 23 % plus petit tout à gauche et 34 % tout à droite, et a passé la vérification chaque fois. Pas testé avec des scans de vrais scanners ou téléphones, ni avec beaucoup d’autres fichiers réels, donc les tailles obtenues seront différentes. Plusieurs à la fois a été vérifié dans le navigateur avec deux à quatre PDF inventés (une ligne pour chacun, ajout et retrait, un PDF verrouillé ouvert dans sa ligne, un endommagé et un vide refusés dans leur propre ligne, un qui ne peut pas être allégé laissé hors du ZIP, et le ZIP contenant les bons fichiers), et avec dix PDF inventés de 2,6 Mo chacun à des tailles d’écran de téléphone sur un ordinateur, traités l’un après l’autre en 22 à 27 secondes. Pas essayé sur un vrai téléphone.
---

## Pourquoi les PDF sont lourds

L’essentiel du poids d’un PDF, ce sont les images. Une photo de ticket prise au téléphone contient douze millions de points. Sur une page format lettre, le quart de cela est déjà plus net que ce que peut montrer n’importe quel écran ou imprimante de bureau.

Le reste, c’est du rangement : la même police enregistrée trois fois, des polices avec toutes leurs lettres quand quelques-unes servent, des parties qu’aucune page n’utilise plus, des instructions de dessin écrites avec plus de chiffres que personne ne peut voir. Ranger cela ne coûte rien en qualité.

## Ce que fait le curseur

- **Tout à gauche.** Seulement le rangement. Les images restent telles quelles et rien n’est perdu.
- **Au quart.** Les images gardent jusqu’à 300 points par pouce à la taille où elles sont imprimées, et au plus 2400 points de large, en JPEG de haute qualité. Les polices sont réduites aux lettres utilisées.
- **Au milieu.** Jusqu’à 220 points par pouce et 1800 points de large. Bien pour lire à l’écran et pour l’impression courante.
- **Aux trois quarts.** Jusqu’à 160 points par pouce et 1400 points de large. Suffisant pour lire à l’écran.
- **Tout à droite.** Jusqu’à 120 points par pouce et 1100 points de large, en qualité moindre. Les petits caractères d’un scan peuvent devenir difficiles à lire.

Toutes les positions intermédiaires marchent aussi, et la ligne sous le curseur dit ce qu’elle fait.

## Quand cela n’aide pas

Certains PDF sont déjà aussi petits que possible. Quand même la position tout à droite ferait gagner moins de 2 %, l’outil retire le curseur et explique pourquoi en une phrase : par exemple que le fichier n’a pas de photos et se compose surtout de texte et de dessins. Vous gardez votre original.
