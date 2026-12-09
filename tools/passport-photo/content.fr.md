---
source: 03ef81a5f92a
updated: 2026-12-07
steps:
  - title: Choisissez un pays
    text: L’outil commence par le pays que suggère le fuseau horaire de votre appareil. Changez-le si votre passeport vient d’ailleurs. Il montre le format demandé par ce pays, la taille que doit avoir la tête et la couleur de fond voulue.
  - title: Choisissez une photo et placez le cadre
    text: Faites glisser le cadre sur votre visage et agrandissez-le ou réduisez-le jusqu’à ce que le haut de votre tête touche la ligne du haut et que votre menton soit dans la bande grisée.
  - title: Enregistrez la photo ou une planche
    text: Téléchargez la photo seule pour un formulaire en ligne, ou une planche de jusqu’à huit copies sur papier photo standard 4 × 6 pouces (10 × 15 cm) à imprimer chez un photographe ou dans une borne. Un petit dessin montre la disposition des copies.
goodToKnow:
  - L’outil règle le format demandé par un pays. C’est le service des passeports qui décide si une photo est acceptée, et il regarde aussi la lumière, l’expression, la netteté et le fond.
  - Cet outil ne change pas le fond. Prenez la photo devant un mur uni de la couleur demandée par votre pays.
  - La photo n’est jamais agrandie au-delà de ce que permet votre image. Si la partie dans le cadre a trop peu de points, l’outil le dit.
  - La photo seule est enregistrée en JPG à 600 points par pouce, la qualité d’impression demandée par les consignes allemandes. La photo seule de l’Inde est enregistrée aux 630 × 810 points demandés par son formulaire en ligne, et sa planche en 35 × 45 mm.
  - Imprimez la planche en taille réelle. Ne choisissez ni « ajuster à la page » ni l’agrandissement sans bordure, sinon les copies n’auront pas la bonne taille.
  - Six photos américaines de 2 × 2 pouces ne remplissent une planche de 4 × 6 pouces que si elles se touchent et touchent les bords du papier, donc cette planche n’a pas de bord blanc. Une impression qui rogne les bords retire un peu aux copies extérieures.
  - Les lignes du repère de tête viennent de la taille de tête de chaque pays. Quand un pays ne donne pas l’espace au-dessus de la tête, l’outil place lui-même la ligne du haut.
  - La page officielle de la Russie ne donne pas de taille de tête, donc aucun repère de tête n’est dessiné pour la Russie.
  - Le pays de départ est déduit sur votre appareil de son fuseau horaire, ou sinon de sa langue. Votre position n’est pas demandée et rien n’est consulté en ligne. Si aucun ne correspond à un pays d’ici, il commence par les États-Unis.
questions:
  - q: Ma photo est-elle envoyée en ligne ?
    a: Non. Elle est ouverte et recadrée sur votre propre appareil, dans votre navigateur. UseThisKit ne la reçoit jamais. Vous pouvez le vérifier en activant le mode avion. L’outil continue de marcher.
  - q: Ma photo sera-t-elle acceptée ?
    a: Seul le service des passeports peut le dire. Cet outil fait seulement correspondre la taille et le cadrage à ce que demande la page officielle du pays. La lumière, l’expression, les lunettes, les ombres et le fond dépendent de vous.
  - q: Peut-il rendre mon fond blanc ?
    a: Pas encore. Changer le fond demande un programme qui reconnaît les personnes, et cet outil n’en a pas. Placez-vous plutôt devant un mur uni de la bonne couleur.
  - q: D’où viennent les formats ?
    a: De la page ou du document officiel de chaque gouvernement, listés plus bas avec la date de lecture. Les règles changent, alors consultez cette page avant de faire votre demande.
  - q: Faut-il une photo imprimée pour un passeport indien ?
    a: Pas dans un Passport Seva Kendra, où la photo est prise. Là où une photo imprimée est demandée, la brochure Passport Seva de l’Inde indique 4,5 × 3,5 cm en couleur sur fond blanc uni, imprimée sur papier photo. Une impression d’ordinateur n’est pas acceptée, alors apportez la planche chez un photographe.
tested: Les formats, le repère de tête et la disposition de la planche sont calculés par une arithmétique vérifiée par des tests unitaires. Dans des tests de navigateur avec une image inventée, une photo du Royaume-Uni est sortie en 827 × 1063 points marquée à 600 points par pouce, une photo de l’Inde en 630 × 810 avec une planche de huit copies, et une photo des États-Unis en 1200 × 1200. Une planche du Royaume-Uni est sortie au format du papier 4 × 6 pouces avec huit copies là où elles devaient être. Une planche des États-Unis contenait six copies bord à bord. Le pays choisi au départ a été vérifié dans des navigateurs réglés sur Londres, New York et la Nouvelle-Zélande. Pas testé avec de vrais visages, de vraies photos de téléphone ni une vraie imprimante, et aucun service des passeports n’a vu de résultat.
---

## Une photo de passeport, c’est surtout une question de taille

Chaque pays dit quelle taille doit avoir sa photo de passeport, et quelle part la tête doit occuper. Une photo de téléphone n’a pas la bonne forme, et la tête n’a pas la bonne taille. Les photographes règlent cela en recadrant la photo dans un cadre. Cet outil fait la même chose, sur votre propre appareil.

## Les pays, et d’où viennent leurs formats

Chaque nombre de cet outil a été lu sur la page ou le document officiel du gouvernement le 7 décembre 2026.

- **France** : 35 × 45 mm, visage de 32 à 36 mm du menton au sommet du crâne, fond uni et clair, pas blanc. [service-public.gouv.fr](https://www.service-public.gouv.fr/particuliers/vosdroits/F10619)
- **Allemagne** : 35 × 45 mm, visage de 32 à 36 mm, fond uni et clair, idéalement gris neutre. [Ambassade d’Allemagne à Prague, fiche d’information](https://prag.diplo.de/resource/blob/1315478/704d3ac103ac48e10599ce1a13b2b5e5/anforderungen-passfotos-dld-data.pdf)
- **Inde** : un fichier photo de 630 × 810 points pour le formulaire en ligne, le visage occupant 80 à 85 % de la photo, fond blanc. [Haut-commissariat de l’Inde à Gaborone, avis sur Passport Seva 2.0](https://www.hcigaborone.gov.in/docs/1764218847Notice%20_%20New%20ICAO-Guidelines.pdf). Imprimée : 4,5 × 3,5 cm en couleur, fond blanc uni, sur papier photo, pas nécessaire dans un Passport Seva Kendra. [Brochure d’instructions Passport Seva](https://www.passportindia.gov.in/AppOnlineProject/pdf/ApplicationformInstructionBooklet-V3.0.pdf)
- **Japon** : 35 × 45 mm, tête de 32 à 36 mm, 2 à 6 mm au-dessus de la tête, fond uni sans ombres. [Ministère des Affaires étrangères du Japon](https://www.mofa.go.jp/mofaj/toko/passport/ic_photo.html)
- **Russie** : 35 × 45 mm, fond blanc. Aucune taille de tête n’est donnée. [Gosuslugi](https://www.gosuslugi.ru/help/faq/foreign_passport/100304)
- **Royaume-Uni** : 35 × 45 mm, tête de 29 à 34 mm, fond uni crème ou gris clair. [GOV.UK](https://www.gov.uk/photos-for-passports/photo-requirements)
- **États-Unis** : 2 × 2 pouces, tête de 1 à 1 3/8 pouce, fond uni blanc ou blanc cassé. [travel.state.gov](https://travel.state.gov/content/travel/en/passports/how-apply/photos.html)

D’autres pays de l’espace Schengen utilisent souvent aussi 35 × 45 mm, mais cet outil ne liste que les pays dont les pages officielles ont pu être lues.

## Ce qu’il ne fait pas

Il ne change pas le fond, ne corrige pas la lumière et ne vérifie pas votre expression. Il ne juge pas si une photo sera acceptée, car seul le service des passeports peut en décider.
