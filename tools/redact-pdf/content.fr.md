---
source: 6b295b9955d2
updated: 2026-12-08
steps:
  - title: Choisissez un PDF
    text: Ouvrez le document. Sur un ordinateur, vous pouvez le déposer sur la page. Un PDF verrouillé demande son mot de passe, qui est vérifié sur votre appareil.
  - title: Masquez ce qui ne doit pas être lu
    text: Allez sur une page et faites glisser sur un nom, un numéro ou un paragraphe. Un cadre peut avoir n’importe quelle largeur et hauteur, ou être un ovale pour un visage, un tampon ou une signature. Faites de même sur chaque page qui en a besoin.
  - title: Enregistrez la copie caviardée
    text: Appuyez sur le bouton. Les parties masquées sont retirées, la copie est vérifiée, et vous pouvez la télécharger ou la partager. Votre PDF d’origine ne change pas.
goodToKnow:
  - Le texte sous un cadre est retiré de la page, pas caché. Sélectionner, copier ou chercher dans le fichier enregistré ne le trouve pas.
  - Une lettre qu’un cadre ne fait que toucher est retirée entière, pour qu’aucune lettre à moitié masquée ne reste lisible.
  - Un ovale est retiré sous forme de fines bandes empilées, donc son bord dans le fichier enregistré fait de très petites marches, il n’est pas parfaitement rond.
  - La partie d’une image ou d’un scan sous un cadre est effacée dans l’image elle-même.
  - Les notes, liens et champs de formulaire qu’un cadre touche sont retirés avec lui, y compris ce qui a été tapé dans le champ.
  - Avant que vous receviez le fichier, il est rouvert et examiné sous chaque cadre. S’il reste quoi que ce soit, aucun fichier n’est créé.
  - Il ne retire que ce que vous masquez. Les mêmes mots sur une autre page, dans un signet, dans le titre du document ou dans une pièce jointe ne sont pas touchés.
  - La copie enregistrée n’a pas de mot de passe, même si l’original en avait un.
questions:
  - q: Mon PDF est-il envoyé en ligne ?
    a: Non. Il est ouvert et modifié sur votre propre appareil, dans votre navigateur. UseThisKit ne le reçoit jamais. Vous pouvez le vérifier vous-même en activant le mode avion. L’outil continue de marcher.
  - q: Quel est le problème avec un rectangle noir dessiné sur le texte ?
    a: Un rectangle dessiné dans un éditeur PDF ou de documents ordinaire se pose par-dessus le texte. Le texte est toujours dans le fichier. N’importe qui peut le sélectionner sous le rectangle, le copier ou supprimer le rectangle. Cela a déjà exposé des noms dans des documents judiciaires et des rapports officiels, plus d’une fois.
  - q: Comment savoir que cela a marché ?
    a: L’outil rouvre la copie enregistrée et lit ce qu’il y a sous chaque cadre. Vous pouvez vérifier aussi. Ouvrez le fichier enregistré, appuyez sur Ctrl+A pour tout sélectionner et collez-le dans un éditeur de texte, ou cherchez un mot que vous avez masqué.
  - q: Trouve-t-il les informations privées à ma place ?
    a: Non. C’est vous qui décidez quoi masquer. Lisez tout le document, y compris les en-têtes, les pieds de page, les marges et la dernière page.
  - q: Est-ce que cela marche sur des pages scannées ?
    a: Oui. Une page scannée est une image. La partie sous un cadre est effacée dans cette image.
tested: Vérifié uniquement avec des PDF de test inventés, pas avec des documents de vrais bureaux. Dans ceux-ci, les mots masqués disparaissent de la page et du fichier enregistré, une lettre qu’un cadre ne fait que toucher est retirée entière, la partie masquée d’une image est effacée, et les notes, liens et un champ de formulaire rempli sous un cadre disparaissent avec leur texte. Pas testé avec des documents scannés par un vrai scanner, avec une écriture de droite à gauche, ni avec de très gros fichiers.
---

## Masqué n’est pas retiré

Caviarder, c’est retirer des informations d’un document avant de le montrer à quelqu’un. Sur papier, on le fait avec un feutre et une photocopie. Dans un PDF, le même geste, un cadre noir, ne fait souvent rien de tel : le cadre est un objet, le texte en est un autre, et les deux sont enregistrés.

Le résultat a l’air caviardé et ne l’est pas. Le texte peut être copié sous le cadre, trouvé par la recherche ou lu par n’importe quel programme qui ouvre le fichier.

## Ce que fait cet outil

Pour chaque cadre que vous dessinez, il retire de la page les lettres en dessous, efface cette partie de toute image, et retire les notes, liens et champs de formulaire qu’il touche. Ensuite il dessine le cadre noir, pour que le lecteur voie que quelque chose a été retiré.

Il enregistre le résultat dans un nouveau fichier qui ne contient pas l’ancien contenu des pages, rouvre ce fichier et regarde sous chaque cadre. Ce n’est qu’alors que vous recevez le téléchargement.

## Ce qu’il ne peut pas faire

Il ne lit pas le document à votre place et ne regarde pas en dehors de vos cadres. Si un nom apparaît sur cinq pages, masquez-le sur les cinq. Les signets, le titre affiché dans la barre de la fenêtre et les fichiers joints à l’intérieur du PDF ne sont pas modifiés par cet outil.
