---
source: b77b3df7c0ce
updated: 2026-12-25
steps:
  - title: Elige tus imágenes
    text: Añade una imagen o muchas. Se pueden mezclar JPG, PNG, WebP y fotos HEIC de iPhone. En un ordenador puedes soltarlas sobre la página.
  - title: Elige el tipo que quieres guardar
    text: Elige JPG, PNG o WebP. Para JPG y WebP un control deslizante fija la calidad, y el tamaño del nuevo archivo de cada imagen se muestra mientras lo mueves.
  - title: Descarga
    text: Guarda una imagen, o todas juntas en un archivo ZIP. Cada una conserva su nombre y recibe su nueva terminación.
goodToKnow:
  - Cada imagen se guarda con su ancho y alto completos. Nada se recorta ni se reduce.
  - JPG va bien para fotos y se abre en todas partes, también en dispositivos antiguos. No tiene partes transparentes, así que se vuelven blancas.
  - PNG guarda cada punto con exactitud y conserva las partes transparentes. Es el indicado para logotipos, capturas de pantalla y dibujos, y hace archivos grandes con las fotos.
  - WebP hace archivos más pequeños que JPG con el mismo aspecto y conserva las partes transparentes. Algunos programas antiguos no lo abren.
  - Un navegador que no puede escribir WebP guarda un PNG y nombra el archivo como lo que es de verdad. Lo dice en la pantalla.
  - La cámara, la fecha y el lugar guardados dentro de una foto no pasan al nuevo archivo.
  - Un WebP animado se guarda solo como su primera imagen.
questions:
  - q: ¿Se suben mis imágenes para convertirlas?
    a: No. Tu propio navegador abre las imágenes y las guarda de nuevo, en tu dispositivo. UseThisKit nunca las recibe. Puedes comprobarlo. Carga esta página, activa el modo avión y convierte una imagen. Sigue funcionando.
  - q: ¿Qué tipo debo elegir?
    a: Para una foto que quieres enviar o subir, JPG. Para un logotipo, una captura de pantalla o cualquier cosa con fondo transparente, PNG. Para las imágenes de tu propio sitio web, WebP. Si un formulario dice qué tipos acepta, elige de su lista.
  - q: ¿Se pierde calidad al convertir?
    a: A PNG, no. Guarda exactamente lo que muestra la imagen. A JPG o WebP se pierde un poco cada vez, normalmente demasiado poco para verse en el extremo de mejor calidad del control. Convertir un JPG a PNG no devuelve lo que el JPG ya había perdido.
  - q: ¿Puede abrir las fotos HEIC de mi iPhone?
    a: Sí. La parte que lee HEIC se descarga la primera vez que añades una foto así, de modo que esa necesita conexión una vez. Después funciona sin conexión, como el resto.
tested: En nuestras pruebas de navegador, imágenes JPG, PNG, WebP y HEIC se guardaron cada una como otro tipo con el mismo ancho y alto, y una imagen con partes transparentes las conservó como PNG. Varias imágenes se guardaron juntas en un ZIP, y la página no envió nada al convertir.
---

## Por qué una imagen necesita otro tipo

Un sitio web rechaza tu archivo porque «solo acepta JPG». Una imprenta pide PNG. Un móvil guardó un WebP de la web y un programa antiguo no lo abre. La imagen está bien. Solo tiene que cambiar la forma en que está guardada.

## Para qué sirve cada tipo

JPG se hizo para fotografías. Descarta detalles que el ojo apenas nota, y el archivo queda pequeño. Los bordes nítidos y las letras son lo primero que sufre, por eso una captura de pantalla guardada como JPG se ve emborronada alrededor del texto.

PNG no descarta nada. Los colores planos, las líneas nítidas y las letras quedan exactos, y el fondo puede ser transparente. Una foto guardada como PNG pesa varias veces más que la misma foto como JPG.

WebP hace las dos cosas con archivos más pequeños, y todos los navegadores actuales lo muestran. Fuera del navegador, la compatibilidad es menos segura. Si la imagen va a un documento o al programa de otra persona, JPG o PNG es la opción segura.

## Muchas imágenes a la vez

Añádelas todas y elige el tipo una vez. Cada fila muestra el tamaño del nuevo archivo. «Descargar todo» las reúne en un ZIP, cada una con su nombre y la nueva terminación.
