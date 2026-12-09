---
source: aa16b962f43d
updated: 2026-12-07
steps:
  - title: Elige tus imágenes
    text: Elige una imagen o varias, en JPG, PNG o WebP. En un ordenador puedes soltarlas sobre la página.
  - title: Indica el tamaño
    text: Escribe el lado más largo en píxeles, pulsa uno de los tamaños habituales o cambia a porcentaje. O elige un tamaño de la lista, como una publicación de Instagram o una miniatura de YouTube, y desliza el marco sobre la parte que quieres guardar.
  - title: Guarda el resultado
    text: Cada imagen muestra su tamaño antes y después. Descárgalas una a una, o todas en un archivo ZIP.
goodToKnow:
  - Con un tamaño a tu medida, la forma de la imagen se mantiene. Nunca se estira ni se recorta.
  - Con un tamaño de la lista, se guarda la parte dentro del marco a ese tamaño exacto. Una imagen cada vez.
  - Los tamaños de la lista se leyeron en las páginas de ayuda de Instagram, Meta y YouTube el 7 de diciembre de 2026.
  - Una imagen nunca se agranda. Si ya tiene el tamaño que indicas, o es más pequeña, se deja como está y la herramienta te lo dice.
  - Un JPG sigue siendo JPG, un PNG sigue siendo PNG, y las partes transparentes de un PNG siguen transparentes.
  - Una imagen WebP sigue siendo WebP donde el navegador puede crear WebP. Safari no puede, y allí crea un PNG.
  - El resultado no lleva datos ocultos como el lugar y la hora de una foto.
  - Una foto de móvil hecha en vertical sale en vertical.
  - Las imágenes de más de unos 16 millones de píxeles se reducen antes por debajo de esa cifra, porque los móviles no pueden dibujar otras mayores.
questions:
  - q: ¿Se suben mis imágenes?
    a: No. Se cambian de tamaño en tu propio dispositivo, dentro de tu navegador. UseThisKit nunca las recibe. Puedes comprobarlo tú mismo activando el modo avión. La herramienta sigue funcionando.
  - q: ¿Qué es un píxel?
    a: Una imagen es una cuadrícula de puntos de color, llamados píxeles. Una foto de móvil tiene unos 4000 píxeles de ancho. Una pantalla muestra entre 1500 y 2500 de ancho.
  - q: ¿Y si mi imagen es demasiado pequeña para el tamaño elegido?
    a: Entonces la parte del marco se guarda con el tamaño que tiene, con la forma correcta, y la herramienta te lo dice. Nunca agranda una imagen, porque eso solo la hace borrosa.
  - q: ¿Qué tamaño elijo?
    a: 1920 va bien para una pantalla completa. 1080 para redes sociales y mensajes. 640 basta para una imagen pequeña en un correo.
  - q: ¿Por qué mi PNG reducido no es mucho más pequeño?
    a: Un PNG guarda cada píxel exactamente, así que solo disminuye con el número de píxeles. Para fotos, Comprimir imagen da archivos mucho más pequeños.
tested: Los tamaños se calculan con operaciones probadas por pruebas unitarias. En pruebas de navegador con imágenes inventadas, una imagen de 640 por 400 con el lado más largo a 320 salió de 320 por 200, la mitad por porcentaje salió igual, una imagen más pequeña mantuvo su tamaño y dos imágenes se guardaron en un ZIP. Con un tamaño de la lista, una imagen inventada de 3000 por 3000 en cuatro colores dio un cuadrado de Instagram de 1080 por 1080 solo con la esquina a la que se movió el marco con el teclado, una imagen HD de 1280 por 720 de la esquina a la que se arrastró, y un marco con pocos píxeles se guardó a 600 por 600 con un aviso claro. No se ha probado con fotos grandes de móviles reales, y los tamaños no se han probado subiéndolos a Instagram o YouTube.
---

## Por qué cambiar el tamaño de una imagen

Una foto recién sacada del móvil es mucho más grande de lo que necesitan la mayoría de los usos. Un formulario con límite de tamaño la rechaza, un correo con diez fotos rebota y una web que la muestra carga despacio.

Menos píxeles es la solución más sencilla. Una foto que pasa de 4000 a 1920 píxeles de ancho tiene menos de una cuarta parte de los píxeles, y en pantalla se ve igual.

## Qué hace esta herramienta

Indicas un tamaño y cada imagen que añades se ajusta a él. El lado más largo toma el tamaño elegido y el otro lado le sigue, así que nada se estira.

## Tamaños de la lista

Elige un tamaño como una publicación de Instagram, una historia, una miniatura de YouTube o una pantalla Full HD, y aparece un marco con esa forma sobre tu imagen. Arrástralo a la parte que quieres y hazlo más grande o más pequeño con su esquina o con la barra. La parte del marco se guarda a ese tamaño exacto.

De dónde salen los tamaños, leídos el 7 de diciembre de 2026:

- Instagram cuadrada (1080 × 1080) y vertical (1080 × 1440): [Centro de ayuda de Instagram](https://help.instagram.com/1631821640426723), que guarda fotos de hasta 1080 de ancho, de 1,91:1 a 3:4.
- Historia (1440 × 2560, 9:16): [guía de Meta para historias](https://www.facebook.com/business/ads-guide/image/instagram-story).
- Miniatura de YouTube (3840 × 2160, 16:9): [Ayuda de YouTube](https://support.google.com/youtube/answer/72431).
- HD (1280 × 720) y Full HD (1920 × 1080): [Ayuda de YouTube](https://support.google.com/youtube/answer/6375112).
