---
source: b77b3df7c0ce
updated: 2026-12-25
steps:
  - title: Choisissez vos images
    text: Ajoutez une image ou plusieurs. JPG, PNG, WebP et photos HEIC d'iPhone peuvent être mélangés. Sur un ordinateur, vous pouvez les déposer sur la page.
  - title: Choisissez le format à enregistrer
    text: Choisissez JPG, PNG ou WebP. Pour JPG et WebP, un curseur règle la qualité, et le poids du nouveau fichier de chaque image s'affiche pendant que vous le déplacez.
  - title: Téléchargez
    text: Enregistrez une image, ou toutes ensemble dans un fichier ZIP. Chacune garde son nom et reçoit sa nouvelle extension.
goodToKnow:
  - Chaque image est enregistrée à sa largeur et sa hauteur entières. Rien n'est rogné ni réduit.
  - Le JPG convient aux photos et s'ouvre partout, même sur d'anciens appareils. Il n'a pas de parties transparentes, qui deviennent donc blanches.
  - Le PNG conserve chaque point exactement et garde les parties transparentes. C'est le bon choix pour les logos, les captures d'écran et les dessins, et il donne de gros fichiers avec les photos.
  - Le WebP donne des fichiers plus petits que le JPG pour le même aspect et garde les parties transparentes. Certains logiciels anciens ne l'ouvrent pas.
  - Un navigateur qui ne sait pas écrire le WebP enregistre un PNG et nomme le fichier pour ce qu'il est vraiment. Il le dit à l'écran.
  - L'appareil photo, la date et le lieu enregistrés dans une photo ne sont pas repris dans le nouveau fichier.
  - Un WebP animé est enregistré sous la forme de sa première image seulement.
questions:
  - q: Mes images sont-elles envoyées pour être converties ?
    a: Non. C'est votre propre navigateur qui ouvre les images et les enregistre de nouveau, sur votre appareil. UseThisKit ne les reçoit jamais. Vous pouvez le vérifier. Chargez cette page, activez le mode avion et convertissez une image. Cela fonctionne toujours.
  - q: Quel format choisir ?
    a: Pour une photo à envoyer ou à mettre en ligne, JPG. Pour un logo, une capture d'écran ou tout ce qui a un fond transparent, PNG. Pour les images de votre propre site web, WebP. Si un formulaire indique les formats acceptés, choisissez dans sa liste.
  - q: La conversion fait-elle perdre de la qualité ?
    a: Vers le PNG, non. Il conserve exactement ce que montre l'image. Vers le JPG ou le WebP, un peu se perd à chaque fois, en général trop peu pour se voir du côté meilleure qualité du curseur. Convertir un JPG en PNG ne rend pas ce que le JPG avait déjà perdu.
  - q: Peut-il ouvrir les photos HEIC de mon iPhone ?
    a: Oui. La partie qui lit le HEIC est téléchargée la première fois que vous ajoutez une telle photo ; celle-là demande donc une connexion une fois. Ensuite, cela fonctionne sans connexion, comme le reste.
tested: Lors de nos tests dans le navigateur, des images JPG, PNG, WebP et HEIC ont chacune été enregistrées dans un autre format à la même largeur et la même hauteur, et une image aux parties transparentes les a gardées en PNG. Plusieurs images ont été enregistrées ensemble dans un ZIP, et la page n'a rien envoyé pendant la conversion.
---

## Pourquoi une image a besoin d'un autre format

Un site refuse votre envoi parce qu'il « n'accepte que le JPG ». Un imprimeur demande du PNG. Un téléphone a enregistré un WebP depuis le web et un ancien logiciel ne l'ouvre pas. L'image est bonne. Seule la façon dont elle est enregistrée doit changer.

## Ce que chaque format fait bien

Le JPG a été conçu pour les photographies. Il écarte des détails que l'œil remarque à peine, et le fichier devient léger. Les bords nets et les lettres en souffrent en premier : c'est pourquoi une capture d'écran en JPG paraît baveuse autour du texte.

Le PNG n'écarte rien. Les aplats de couleur, les traits nets et les lettres restent exacts, et le fond peut être transparent. Une photo en PNG pèse plusieurs fois plus que la même photo en JPG.

Le WebP fait les deux avec des fichiers plus petits, et tous les navigateurs actuels l'affichent. Hors du navigateur, la prise en charge est moins sûre. Si l'image part dans un document ou vers le logiciel de quelqu'un d'autre, JPG ou PNG est le choix sûr.

## Beaucoup d'images à la fois

Ajoutez-les toutes et choisissez le format une seule fois. Chaque ligne montre le poids du nouveau fichier. « Tout télécharger » les réunit dans un ZIP, chacune sous son nom avec la nouvelle extension.
