---
source: 045fda6a5537
updated: 2026-12-08
steps:
  - title: Elige tus imágenes
    text: Elige una imagen o varias, en JPG, PNG o WebP. En un ordenador puedes soltarlas sobre la página.
  - title: Mueve la barra
    text: Desliza desde la mejor calidad hacia el archivo más pequeño. Los tamaños cambian mientras deslizas, y cada imagen muestra cuánto se ha ahorrado.
  - title: Guarda el resultado
    text: Descárgalas una a una, o todas juntas en un archivo ZIP. Tus imágenes originales no cambian.
goodToKnow:
  - El número de píxeles no cambia. Solo cambia la precisión con que se guarda cada píxel.
  - El ahorro que se muestra es el real. Cada imagen se vuelve a crear al mover la barra, y se mide su tamaño de verdad.
  - Si una imagen no se hace más pequeña, no se ofrece para descargar. En ese caso quédate con la original.
  - El resultado se guarda como JPG, o como WebP si lo eliges. WebP ocupa menos con la misma calidad, y todos los navegadores actuales lo muestran.
  - En un JPG, las partes transparentes de un PNG se vuelven blancas. Elige WebP para conservarlas.
  - Safari no puede crear WebP. Allí crea un PNG, que a menudo no ocupa menos, y la herramienta te lo dice.
  - El resultado no lleva datos ocultos como el lugar y la hora de una foto.
questions:
  - q: ¿Se suben mis imágenes?
    a: No. Se hacen más pequeñas en tu propio dispositivo, dentro de tu navegador. UseThisKit nunca las recibe. Puedes comprobarlo tú mismo activando el modo avión. La herramienta sigue funcionando.
  - q: ¿Se notará la diferencia?
    a: En el primer tercio de la barra, casi nunca. En el medio, solo si haces zoom. Al final de todo, en zonas lisas como el cielo pueden verse cuadros.
  - q: ¿Por qué mi PNG se ha convertido en JPG?
    a: Un PNG guarda cada píxel exactamente, y eso hace que las fotos ocupen mucho. El ahorro viene de guardarlas como lo hace JPG o WebP. Para un dibujo o una captura con texto nítido, un PNG suele ser ya la mejor opción.
  - q: ¿Reduzco el tamaño en píxeles o comprimo?
    a: Las dos cosas ayudan, y se suman. Si la imagen tiene muchos más píxeles de los que necesita, reduce primero su tamaño y luego comprímela.
tested: En pruebas de navegador con imágenes de prueba, un JPG salió más pequeño con el mismo número de píxeles, un punto más a la derecha de la barra dio un archivo más pequeño, el ahorro mostrado coincidió con el archivo guardado, y dos imágenes se guardaron en un solo ZIP. No se ha probado con fotos de móviles reales, así que el ahorro real será distinto. Cómo se ve una imagen a lo largo de la barra solo se ha juzgado a ojo, sin medirlo.
---

## Por qué las imágenes ocupan más de lo necesario

Las cámaras y los móviles guardan las fotos con mucha calidad, para que no se pierda nada antes de editarlas. Para ver una foto en una pantalla, la mayor parte de esa precisión no se nota. Guardar los píxeles con un poco menos de precisión quita casi todo el peso del archivo y casi nada de su aspecto.

## Qué hace la barra

Indica con cuánta precisión se guardan los píxeles. A la izquierda, la copia casi no se distingue del original. Al moverla a la derecha, cambias un poco de precisión por un archivo más pequeño. La herramienta crea la copia real esté donde esté la barra, así que los tamaños que ves son los que obtienes.

## Cuándo no sirve

Una imagen que ya estaba muy comprimida no se hace más pequeña, e incluso puede crecer. La herramienta te lo dice, y te quedas con la original.
