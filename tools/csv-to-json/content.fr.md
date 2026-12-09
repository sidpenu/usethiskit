---
source: 28b7a463a564
updated: 2026-12-08
steps:
  - title: Collez ou ouvrez votre tableau
    text: Collez le CSV dans la zone de gauche, déposez un fichier n’importe où sur la page, ou appuyez sur Ouvrir un fichier. Pour aller dans l’autre sens, choisissez JSON en CSV.
  - title: Vérifiez les deux options
    text: Indiquez si la première ligne contient les noms des colonnes, et si les nombres simples doivent devenir des nombres.
  - title: Copiez ou téléchargez le résultat
    text: La zone de droite se met à jour pendant que vous tapez. Copiez-la, ou enregistrez-la dans un fichier.
goodToKnow:
  - Une cellule ne devient un nombre que si ce nombre se réécrit exactement pareil. Ainsi 42 et 4.5 deviennent des nombres, tandis que 007, 4.50, un numéro de téléphone et un identifiant de 20 chiffres restent du texte.
  - Virgules, points-virgules, tabulations et barres verticales sont tous compris comme séparateurs. Celui qui est utilisé est déduit de la première ligne.
  - Les cellules entre guillemets peuvent contenir le séparateur, des retours à la ligne et des guillemets.
  - Une colonne sans nom s’appelle « column 3 », et un nom utilisé deux fois reçoit « (2) ». L’outil vous le dit quand il a dû le faire.
  - Du JSON vers le CSV, les nombres sont copiés tels qu’ils étaient écrits. Une liste ou un enregistrement dans une cellule est gardé en texte JSON, car une cellule de tableau ne peut pas le contenir.
  - Un texte de plus de 1,5 Mo environ est traité quand vous appuyez sur le bouton, pas à chaque touche.
questions:
  - q: Mes données sont-elles envoyées à un serveur ?
    a: Non. La conversion se fait sur votre propre appareil, dans votre navigateur. UseThisKit ne reçoit jamais ce que vous collez. Vous pouvez le vérifier vous-même en activant le mode avion. L’outil continue de marcher.
  - q: Pourquoi d’autres convertisseurs changent-ils mes codes et identifiants ?
    a: Ils transforment en nombre tout ce qui est fait de chiffres. Un nombre ne peut pas commencer par un zéro, donc le code postal 01234 devient 1234, et il ne tient qu’environ 15 chiffres, donc un long identifiant est arrondi. Cet outil laisse ces cellules en texte.
  - q: Mon fichier utilise des points-virgules. Est-ce que ça marche ?
    a: Oui. Dans beaucoup de pays, les tableurs exportent avec des points-virgules, parce que la virgule sert dans les prix. L’outil le remarque et indique le séparateur trouvé.
  - q: Puis-je ouvrir le CSV obtenu dans Excel ou Google Sheets ?
    a: Oui. C’est un CSV ordinaire avec des virgules. Sachez qu’un tableur peut lui-même supprimer les zéros en tête quand il ouvre n’importe quel CSV. Cela se passe dans le tableur, pas dans le fichier.
tested: Vérifié par des tests unitaires sur des tableaux inventés, avec des cellules entre guillemets contenant virgules, retours à la ligne et guillemets, quatre sortes de séparateurs, des lignes courtes et longues, des noms de colonnes répétés, et un tableau qui passe en JSON et revient sans changement. Pas testé avec des exports de vrais tableurs, ni avec des fichiers dans d’anciens encodages comme Windows-1252.
---

## Un tableau et une liste d’enregistrements, c’est la même chose

Un fichier CSV est un tableau : une ligne par rangée, avec un séparateur entre les cellules. JSON contient la même information sous forme de liste d’enregistrements, chacun avec des valeurs nommées. Les programmes et les services web veulent surtout du JSON. Les gens et les tableurs ont surtout du CSV.

Passer de l’un à l’autre est simple, et pourtant cela tourne souvent mal d’une même façon.

## Ce qui tourne mal

La plupart des convertisseurs regardent chaque cellule et, si elle est faite de chiffres, la transforment en nombre. Cela abîme sans prévenir tout ce qui ressemble seulement à un nombre : un code postal qui commence par zéro, un code produit, un numéro de téléphone, une référence bancaire, un long identifiant.

Cet outil ne fait d’une cellule un nombre que si rien n’est perdu. Tout le reste reste du texte, et il vous dit combien de cellules il a gardées en texte pour cette raison. Vous pouvez aussi désactiver la conversion et garder toutes les cellules en texte.

## Dans l’autre sens

JSON en CSV prend une liste d’enregistrements et crée une colonne pour chaque nom trouvé, dans l’ordre où ils apparaissent pour la première fois. Un enregistrement auquel manque un nom laisse cette cellule vide.
