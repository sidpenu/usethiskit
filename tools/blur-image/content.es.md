---
source: 1068fc814d1d
updated: 2026-12-08
steps:
  - title: Elige una imagen
    text: Una captura o una foto, en JPG, PNG o WebP. En un ordenador puedes soltarla sobre la página.
  - title: Tapa lo que no debe verse
    text: Arrastra por encima de un nombre o un número. Para caras, pulsa Buscar caras y cada cara que encuentre recibe un óvalo. Revisa la imagen y, con Óvalo elegido, toca cualquier cara que se le haya escapado. Mueve un recuadro arrastrándolo, y cambia su tamaño desde la esquina. Difuminar está elegido al empezar. Para texto y números, elige Tapar en negro.
  - title: Guarda la copia
    text: Pulsa el botón para crear la copia y después descárgala o compártela. Tu imagen original no cambia.
goodToKnow:
  - Las partes tapadas se sustituyen en la propia imagen. No se pone nada encima que alguien pueda quitar.
  - Para texto y números, usa Tapar en negro. Un texto que solo está difuminado o pixelado a veces se puede adivinar.
  - Cada recuadro es un rectángulo o un óvalo. Un óvalo tapa solo la parte redonda de dentro de su recuadro. Las esquinas de alrededor quedan como estaban.
  - Buscar caras busca caras en tu dispositivo y pone un óvalo en cada una que encuentra. Se le pueden escapar caras, sobre todo pequeñas, giradas, tapadas, borrosas u oscuras. Revisa siempre toda la imagen y toca cualquier cara que falte.
  - La primera vez que pulsas Buscar caras, el buscador de caras se descarga de este sitio, unos 15 MB. Después este navegador lo guarda con el resto del sitio, y también funciona sin conexión.
  - Difuminar y Pixelar trabajan con cuadros grandes, cada uno de al menos un tercio del lado más corto del recuadro, así que los detalles finos no sobreviven.
  - La copia no lleva datos ocultos como el lugar y la hora de una foto.
  - También puedes trabajar sin arrastrar. Añade un recuadro, muévelo con las flechas del teclado y cambia su tamaño con Mayúsculas y las flechas.
  - Un PNG sigue siendo PNG y un JPG sigue siendo JPG. Una imagen WebP se guarda como PNG.
  - Las imágenes de más de unos 16 millones de píxeles se guardan un poco más pequeñas, y la herramienta te lo dice.
questions:
  - q: ¿Se sube mi imagen?
    a: No. Se abre y se cambia en tu propio dispositivo, dentro de tu navegador. UseThisKit nunca la recibe. Puedes comprobarlo tú mismo activando el modo avión. La herramienta sigue funcionando.
  - q: ¿Alguien puede quitar el recuadro negro y ver lo que había debajo?
    a: No. Los píxeles que quedan bajo el recuadro se pintan de negro antes de crear la copia. La copia no contiene los píxeles antiguos en ninguna parte.
  - q: ¿Es seguro difuminar?
    a: Para caras y paisajes, sí. Para texto es más débil. Hay quien ha reconstruido texto difuminado o pixelado probando letras hasta que el difuminado coincide. Tapar en negro no deja nada que comparar.
  - q: ¿Por qué no pintar encima con el editor de fotos del móvil?
    a: Mucha gente lo hace, con un rotulador que parece opaco y en realidad es algo transparente. Si luego se sube el brillo, el texto vuelve a verse. Algunos editores además guardan el original dentro del archivo. Esta herramienta no hace ninguna de las dos cosas.
  - q: ¿Buscar caras encuentra todas las caras?
    a: No, y ningún buscador de caras lo hace. Encuentra la mayoría de las caras claras que miran hacia la cámara. Se le pueden escapar caras pequeñas, giradas, tapadas en parte, borrosas, en sombra o muy oscuras, y todavía no se ha comprobado con un conjunto variado de fotos reales. Revisa toda la imagen antes de compartirla y toca cualquier cara que falte. Si pone un óvalo sobre algo que no es una cara, quítalo.
  - q: ¿Se envía mi imagen a algún sitio para buscar las caras?
    a: No. El buscador de caras se descarga en tu dispositivo y las caras se buscan ahí. Tu imagen nunca sale de él.
  - q: ¿Cambia el resto de la imagen?
    a: En un PNG, cada píxel fuera de tus recuadros queda exactamente como estaba. Un JPG se vuelve a guardar con calidad alta, lo que puede cambiar los píxeles muy ligeramente, como pasa siempre al guardar un JPG.
tested: Probado solo con imágenes de prueba inventadas, en cinco navegadores de prueba (tres en un ordenador y dos configurados como móviles). En un PNG guardado, cada píxel bajo un recuadro negro era negro puro y cada píxel fuera de él no cambió. Con un óvalo, los píxeles de dentro eran negros y las esquinas de su recuadro no cambiaron, y un toque con Óvalo elegido puso un óvalo. Un JPG guardado no tenía ninguno de los datos ocultos del teléfono de la foto de prueba. Se comprueba que Difuminar y Pixelar, también en un óvalo, dependen solo del color medio de cada cuadrado. Buscar caras se probó solo con caras dibujadas e inventadas (cuatro en una imagen de 1600 por 1000 píxeles y seis pequeñas en una foto de 4000 por 3000). Cada cara dibujada recibió un óvalo en el sitio correcto, el PNG guardado era negro en cada cara, una imagen sin caras lo dijo, no se descargó nada salvo los tres archivos del buscador de caras desde este sitio, y volvió a funcionar con el servidor apagado. No probado con un dedo de verdad en un móvil real, con fotos de más de 12 millones de píxeles ni con fotos de personas reales. No se sabe con qué frecuencia se le escapan caras según el tono de piel, la edad, las gafas, lo que cubre la cabeza, la luz o las multitudes, así que hay que contar con que se le escapen. Nadie ha intentado recuperar texto difuminado a partir de sus resultados.
---

## Tapar no es lo mismo que ocultar

Una captura de una transferencia, un chat, una tarjeta de embarque o un documento de identidad suele tener una línea que no debería viajar con ella. Lo habitual es pintar por encima. Eso solo funciona si lo que pintas sustituye de verdad a lo que hay debajo.

A menudo no es así. Un rotulador en una app de fotos puede ser transparente. Un recuadro dibujado en un editor de documentos queda encima del texto, y el texto sigue en el archivo. Un recorte se puede deshacer si la app guarda el original.

## Qué hace esta herramienta

Abre tu imagen como simples puntos de color. Donde dibujas un recuadro, sustituye esos puntos. Después crea una imagen nueva con los puntos que quedan. Los antiguos no están en el archivo nuevo.

## Qué forma de tapar elegir

- **Tapar en negro** para todo lo escrito, como nombres, direcciones, números de cuenta, códigos y matrículas.
- **Difuminar** o **Pixelar** para caras y fondos, donde un recuadro negro quedaría muy brusco.

## Tapar caras

Pulsa **Buscar caras**. La herramienta busca caras en tu dispositivo y pone un óvalo en cada una que encuentra. La primera vez, el buscador de caras se descarga de este sitio, unos 15 MB. Después está listo al momento.

Ella propone, tú decides. Arrastra un óvalo para moverlo, arrastra su esquina para ajustarlo, o quítalo. Luego revisa toda la imagen: a un buscador de caras se le pueden escapar caras pequeñas, giradas, tapadas en parte, borrosas o en sombra. Con **Óvalo** elegido, toca cualquier cara que falte, y aparece ahí un óvalo del tamaño de una cara en una foto de grupo.

## Lo que no puede hacer

Aparte de las caras, no busca partes privadas, y hasta las caras se le pueden escapar. Revisa toda la imagen, también los reflejos, las pestañas del navegador y las esquinas de la pantalla.
