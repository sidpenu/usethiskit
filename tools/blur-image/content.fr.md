---
source: 1068fc814d1d
updated: 2026-12-08
steps:
  - title: Choisissez une image
    text: Une capture d’écran ou une photo, en JPG, PNG ou WebP. Sur un ordinateur, vous pouvez la déposer sur la page.
  - title: Masquez ce qui ne doit pas se voir
    text: Faites glisser sur un nom ou un numéro. Pour les visages, appuyez sur Trouver les visages et chaque visage trouvé reçoit un ovale. Vérifiez l’image et, avec Ovale choisi, touchez un visage qu’il a manqué. Déplacez un cadre en le faisant glisser, et redimensionnez-le par son coin. Flouter est choisi au départ. Pour du texte et des chiffres, choisissez Masquer en noir.
  - title: Enregistrez la copie
    text: Appuyez sur le bouton pour créer la copie, puis téléchargez-la ou partagez-la. Votre image d’origine ne change pas.
goodToKnow:
  - Les parties masquées sont remplacées dans l’image elle-même. Rien n’est posé par-dessus que quelqu’un pourrait enlever.
  - Pour du texte et des chiffres, utilisez Masquer en noir. Un texte seulement flouté ou pixellisé peut parfois être deviné.
  - Chaque cadre est un rectangle ou un ovale. Un ovale ne masque que la partie ronde à l’intérieur de son cadre. Les coins autour restent tels quels.
  - Trouver les visages cherche les visages sur votre appareil et place un ovale sur chacun de ceux qu’il trouve. Il peut en manquer, le plus souvent petits, tournés, cachés, flous ou sombres. Regardez toujours toute l’image, et touchez un visage manqué.
  - La première fois que vous appuyez sur Trouver les visages, le détecteur de visages est téléchargé depuis ce site, environ 15 Mo. Ensuite ce navigateur le garde avec le reste du site, et il marche aussi sans connexion.
  - Flouter et Pixelliser travaillent par grands carrés, chacun d’au moins un tiers du plus petit côté du cadre, si bien que les détails fins ne survivent pas.
  - La copie ne contient aucune information cachée, comme le lieu et l’heure d’une photo.
  - Vous pouvez aussi travailler sans faire glisser. Ajoutez un cadre, déplacez-le avec les flèches du clavier et redimensionnez-le avec Maj et les flèches.
  - Un PNG reste un PNG et un JPG reste un JPG. Une image WebP est enregistrée en PNG.
  - Les images de plus d’environ 16 millions de pixels sont enregistrées un peu plus petites, et l’outil vous le dit.
questions:
  - q: Mon image est-elle envoyée en ligne ?
    a: Non. Elle est ouverte et modifiée sur votre propre appareil, dans votre navigateur. UseThisKit ne la reçoit jamais. Vous pouvez le vérifier vous-même en activant le mode avion. L’outil continue de marcher.
  - q: Quelqu’un peut-il enlever le cadre noir et voir ce qu’il y avait dessous ?
    a: Non. Les pixels sous le cadre sont remplacés par du noir avant que la copie soit créée. La copie ne contient les anciens pixels nulle part.
  - q: Flouter, est-ce sûr ?
    a: Pour les visages et les paysages, oui. Pour du texte, c’est plus faible. Des gens ont reconstitué du texte flouté ou pixellisé en essayant des lettres jusqu’à ce que le flou corresponde. Masquer en noir ne laisse rien à comparer.
  - q: Pourquoi ne pas simplement dessiner dessus dans l’éditeur photo de mon téléphone ?
    a: Beaucoup de gens le font, avec un surligneur qui paraît opaque mais est légèrement transparent. En augmentant la luminosité, le texte réapparaît. Certains éditeurs gardent aussi l’original dans le fichier. Cet outil ne fait ni l’un ni l’autre.
  - q: Trouver les visages trouve-t-il tous les visages ?
    a: Non, et aucun détecteur de visages ne le fait. Il trouve la plupart des visages nets tournés vers l’appareil. Il peut manquer des visages petits, détournés, en partie cachés, flous, dans l’ombre ou très sombres, et il n’a pas encore été vérifié sur un ensemble varié de vraies photos. Regardez toute l’image avant de la partager, et touchez un visage manqué. S’il place un ovale sur quelque chose qui n’est pas un visage, retirez-le.
  - q: Mon image est-elle envoyée quelque part pour trouver les visages ?
    a: Non. Le détecteur de visages est téléchargé sur votre appareil et les visages y sont trouvés. Votre image ne le quitte jamais.
  - q: Le reste de l’image change-t-il ?
    a: Dans un PNG, chaque pixel hors de vos cadres reste exactement le même. Un JPG est réenregistré en haute qualité, ce qui peut changer très légèrement des pixels, comme à chaque enregistrement d’un JPG.
tested: Vérifié uniquement avec des images de test inventées, dans cinq navigateurs de test (trois sur ordinateur, deux réglés comme des téléphones). Dans un PNG enregistré, chaque pixel sous un cadre noir était noir pur et chaque pixel hors du cadre était inchangé. Avec un ovale, les pixels à l’intérieur étaient noirs et les coins de son cadre inchangés, et un appui avec Ovale choisi a placé un ovale. Un JPG enregistré ne contenait aucune des informations cachées du téléphone de la photo de test. Flouter et Pixelliser, aussi dans un ovale, sont vérifiés comme ne dépendant que de la couleur moyenne de chaque carré. Trouver les visages a été vérifié uniquement sur des visages dessinés inventés (quatre dans une image de 1600 sur 1000 pixels, six petits dans une photo de 4000 sur 3000). Chaque visage dessiné a reçu un ovale au bon endroit, le PNG enregistré était noir sur chaque visage, une image sans visage l’a indiqué, rien n’a été téléchargé à part les trois fichiers du détecteur de visages depuis ce site, et il a de nouveau marché avec le serveur éteint. Pas testé avec un vrai doigt sur un vrai téléphone, sur des photos de plus de 12 millions de pixels, ni sur des photos de vraies personnes. On ne sait pas à quelle fréquence il manque des visages selon la couleur de peau, l’âge, les lunettes, ce qui couvre la tête, la lumière ou la foule, donc des oublis sont à prévoir. Personne n’a essayé de retrouver un texte flouté à partir de ses résultats.
---

## Masquer n’est pas cacher

Une capture d’un virement, d’une discussion, d’une carte d’embarquement ou d’une pièce d’identité a souvent une ligne qui ne devrait pas voyager avec elle. Le réflexe habituel est de gribouiller dessus. Cela ne marche que si le gribouillage remplace vraiment ce qu’il y a dessous.

Souvent, ce n’est pas le cas. Un feutre dans une appli photo peut être transparent. Un cadre dessiné dans un traitement de texte se pose sur le texte, et le texte reste dans le fichier. Un recadrage peut être annulé quand l’appli garde l’original.

## Ce que fait cet outil

Il ouvre votre image comme de simples points de couleur. Là où vous dessinez un cadre, il remplace ces points. Ensuite, il crée une nouvelle image avec les points qui restent. Les anciens ne sont pas dans le nouveau fichier.

## Quel masque choisir

- **Masquer en noir** pour tout ce qui est écrit, comme les noms, adresses, numéros de compte, codes et plaques d’immatriculation.
- **Flouter** ou **Pixelliser** pour les visages et les arrière-plans, là où un cadre noir serait trop brutal.

## Masquer des visages

Appuyez sur **Trouver les visages**. L’outil cherche les visages sur votre appareil et place un ovale sur chacun de ceux qu’il trouve. La première fois, le détecteur de visages est téléchargé depuis ce site, environ 15 Mo. Ensuite il est prêt tout de suite.

Il propose, vous décidez. Faites glisser un ovale pour le déplacer, tirez son coin pour l’ajuster, ou retirez-le. Puis regardez toute l’image : un détecteur de visages peut manquer des visages petits, détournés, en partie cachés, flous ou dans l’ombre. Avec **Ovale** choisi, touchez un visage manqué, et un ovale de la taille d’un visage sur une photo de groupe s’y place.

## Ce qu’il ne peut pas faire

À part les visages, il ne cherche pas les parties privées, et même des visages peuvent être manqués. Regardez toute l’image, y compris les reflets, les onglets du navigateur et le coin de l’écran.
