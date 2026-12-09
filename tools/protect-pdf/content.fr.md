---
source: 8cbe611bf4f0
updated: 2026-12-08
steps:
  - title: Choisissez un PDF
    text: Ouvrez le document. Sur un ordinateur, vous pouvez le déposer sur la page.
  - title: Tapez un mot de passe, deux fois
    text: Choisissez un mot de passe et retapez-le pour être sûr. Si le PDF est déjà verrouillé, tapez son mot de passe pour l’ouvrir, et l’outil vous propose de le retirer.
  - title: Enregistrez la copie
    text: Téléchargez ou partagez la copie verrouillée. Envoyez le mot de passe à l’autre personne par un autre moyen, pas dans le même message.
goodToKnow:
  - Le verrou est un chiffrement AES avec une clé de 256 bits, le plus fort qu’un PDF puisse porter. En pratique, sa force est celle de votre mot de passe.
  - Un long mot de passe fait de plusieurs mots est bien plus difficile à deviner qu’un mot de passe court et astucieux.
  - Il n’existe aucun moyen de récupérer un mot de passe oublié. Gardez votre PDF d’origine.
  - Après l’enregistrement, la copie est rouverte. Elle doit refuser un mauvais mot de passe et s’ouvrir avec le vôtre, sinon aucun fichier n’est créé.
  - Dans cet outil, un mot de passe ne peut pas contenir de virgule.
  - Retirer un mot de passe demande le mot de passe. Cet outil ne force pas les fichiers verrouillés.
  - Pages, notes, liens, contenu des formulaires et signets restent tels quels.
questions:
  - q: Mon PDF ou mon mot de passe sont-ils envoyés en ligne ?
    a: Non. Le fichier est verrouillé sur votre propre appareil, dans votre navigateur. UseThisKit ne reçoit jamais ni le fichier ni le mot de passe. Vous pouvez le vérifier vous-même en activant le mode avion. L’outil continue de marcher.
  - q: Un PDF protégé par mot de passe est-il sûr ?
    a: Le contenu est chiffré et illisible sans le mot de passe. Quelqu’un qui a le fichier peut quand même essayer des mots de passe les uns après les autres, aussi vite que son ordinateur le permet. Un mot de passe court ou courant tombe vite. Un long, non.
  - q: Cet outil peut-il ouvrir un PDF dont j’ai oublié le mot de passe ?
    a: Non. Il ne peut retirer qu’un mot de passe que vous connaissez.
  - q: L’autre personne aura-t-elle besoin d’un logiciel spécial ?
    a: Non. Tout lecteur PDF courant demande le mot de passe et ouvre le fichier.
tested: Vérifié uniquement avec des PDF de test inventés. Une copie verrouillée refuse de s’ouvrir sans le mot de passe ou avec un mauvais, s’ouvre avec le bon, et son texte est illisible dans le fichier. Les mots de passe avec accents, espaces, symboles et caractères chinois fonctionnent. Retirer le mot de passe d’un fichier de test verrouillé donne une copie qui s’ouvre librement avec les mêmes pages. Pas testé en ouvrant les copies verrouillées dans d’autres lecteurs PDF.
---

## Quand un mot de passe est le bon outil

Un mot de passe sur un PDF convient à un document qui doit passer par un chemin dont vous n’êtes pas tout à fait sûr : une fiche de paie par e-mail, un contrat dans un dossier partagé, le scan d’une pièce d’identité envoyé à une agence. Celui qui récupère le fichier en route n’obtient que des données chiffrées.

Il protège le fichier pendant le trajet et pendant qu’il est stocké. Il ne contrôle pas ce que fait le destinataire après l’avoir ouvert.

## Choisir le mot de passe

C’est la longueur qui compte le plus. Quatre mots ordinaires à la suite se disent facilement au téléphone et se devinent bien plus difficilement que huit caractères mélangés. Ne réutilisez pas un mot de passe qui protège autre chose.

Envoyez le mot de passe séparément : par téléphone, ou dans une autre application que celle qui transporte le fichier.

## Retirer un mot de passe

Si vous ouvrez chaque mois le même relevé verrouillé, vous voudrez peut-être une copie sans verrou pour vos archives. Ouvrez-le ici avec son mot de passe et enregistrez une copie déverrouillée. Gardez cette copie en lieu sûr : toute personne qui l’obtient peut la lire.
