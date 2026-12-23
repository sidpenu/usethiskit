---
source: e1c0b7e946ac
updated: 2026-12-23
steps:
  - title: Elige un PDF
    text: Abre el documento. En un ordenador puedes soltarlo sobre la página. Para hacer varios a la vez, elígelos o suéltalos juntos, o pulsa Añadir más PDF.
  - title: Elige cuánto reducirlo
    text: Desliza desde la mejor calidad hacia el archivo más pequeño. Mientras deslizas ves una estimación del nuevo tamaño. Al soltar, se hace la copia y se muestran su tamaño exacto y el ahorro.
  - title: Guarda la copia más pequeña
    text: Mira la vista previa de las páginas comprimidas y compárala con el original si quieres. Cuando te convenza, descarga o comparte la copia. Tu PDF original no cambia.
goodToKnow:
  - Puedes reducir varios PDF a la vez. Un solo control los ajusta todos, cada archivo muestra su nuevo tamaño y Descargar todo los guarda en un ZIP. Un PDF que no se reduciría al menos un 2% no entra en el ZIP, y su fila te dice que te quedes con el original.
  - Antes de descargar, una vista previa muestra cada página tal como queda en la copia comprimida. Un toque cambia al original para comparar.
  - El texto y los dibujos quedan igual de nítidos en todos los ajustes. Solo las imágenes pueden perder calidad.
  - El extremo izquierdo del control deja todas las imágenes como están. Ahí no se pierde nada. Aun así reescribe el dibujo de las páginas de forma más compacta, lo que puede ahorrar mucho en archivos de algunos programas de diseño e impresión.
  - Las imágenes se reducen según el tamaño con que se imprimen en la página. Una foto grande mostrada como un sello pequeño se reduce mucho más que una que llena la página.
  - Un tamaño que empieza por «Unos» es una estimación, calculada a partir de unos pocos puntos medidos en segundo plano. El tamaño sin «Unos» es el tamaño real de la copia que descargas.
  - Un documento escaneado es todo imágenes, así que es lo que más se reduce, y sus letras se ven un poco más suaves hacia la derecha del control.
  - Un PDF que es sobre todo texto suele reducirse mucho solo con el extremo izquierdo, sin perder nada.
  - Si una imagen no fuera a quedar más pequeña, se deja exactamente como estaba. Las imágenes pequeñas y los dibujos sencillos a menudo se vuelven a guardar sin ninguna pérdida.
  - Una imagen con partes transparentes se reduce junto con la parte que la hace transparente, para que las dos sigan encajando.
  - Los escaneos en blanco y negro se dejan como están. Esta herramienta no tiene forma de guardarlos más compactos.
  - Las fuentes que lleva el archivo se recortan a las letras que usa. En un archivo con formulario se conservan enteras, porque un campo puede necesitar letras que nadie ha escrito todavía.
  - Se conservan las notas, los enlaces, el contenido de los formularios y los marcadores.
  - La copia se vuelve a abrir y se comprueba. Debe tener las mismas páginas con el mismo texto, y cada página se dibuja y se compara con el original: fuera de las imágenes no puede cambiar nada, y las imágenes solo pueden cambiar un poco. Si no, no se crea ningún archivo.
  - La copia guardada no tiene contraseña, aunque el original la tuviera.
questions:
  - q: ¿Se sube mi PDF?
    a: No. Se hace más pequeño en tu propio dispositivo, dentro de tu navegador. UseThisKit nunca lo recibe. Puedes comprobarlo tú mismo activando el modo avión. La herramienta sigue funcionando.
  - q: ¿Cuánto más pequeño quedará?
    a: Depende de lo que tenga dentro. Un escaneo hecho con el móvil puede quedar en una quinta parte o menos. Un informe que ya está ordenado puede cambiar muy poco. La herramienta muestra el tamaño antes y después en cualquier posición del control. Cuando ningún ajuste ayuda, retira el control y explica por qué.
  - q: ¿Dónde pongo el control?
    a: Empieza por el centro y mira el tamaño. Si el archivo sigue por encima del límite que te dieron, muévelo a la derecha. Usa el extremo izquierdo para todo lo que necesite que ninguna imagen se toque.
  - q: ¿Puedo ver el resultado antes de descargarlo?
    a: Sí. Debajo del tamaño, la herramienta muestra las páginas de la copia comprimida. Pulsa Original para ver la misma página antes de comprimir, y pasa las páginas con Siguiente y Anterior.
  - q: ¿Se puede deshacer?
    a: Tu archivo original no cambia, así que guárdalo. Una imagen que se redujo en la copia no puede volver a ser nítida a partir de la copia.
tested: Comprobado con PDF de prueba inventados y con un documento real, solo sus tamaños. Con los archivos inventados, una foto grande dibujada pequeña se guardó con los puntos por pulgada que pide el control, una foto dibujada dos veces conservó los puntos que necesita su uso más grande, una imagen con partes transparentes se redujo con su máscara y siguió encajando, las imágenes diminutas se volvieron a guardar sin pérdida, una fuente incrustada entera se recortó con cada página dibujada exactamente igual, un archivo con formulario conservó su fuente entera, los escaneos en blanco y negro se dejaron como estaban, y se conservaron las notas, los enlaces, el contenido de los formularios y los marcadores. El documento real, de 8 páginas y 2,23 MB dibujado casi todo con formas, quedó un 23 % más pequeño en el extremo izquierdo y un 34 % en el derecho, y pasó la comprobación cada vez. No probado con escaneos de escáneres o móviles reales ni con muchos otros archivos reales, así que los tamaños que obtengas serán distintos. Varios a la vez se comprobó en el navegador con dos a cuatro PDF inventados (una fila para cada uno, añadir y quitar, uno con contraseña abierto en su fila, uno dañado y uno vacío rechazados en su propia fila, uno que no se reduce fuera del ZIP, y el ZIP con los archivos correctos), y con diez PDF inventados de 2,6 MB cada uno con tamaños de pantalla de móvil en un ordenador, hechos uno tras otro en 22 a 27 segundos. No se probó en un móvil real.
---

## Por qué pesan tanto los PDF

Casi todo el peso de un PDF son imágenes. Una foto de un recibo hecha con el móvil tiene doce millones de puntos. En una página del tamaño de una carta, una cuarta parte de eso ya es más nítida de lo que puede mostrar cualquier pantalla o impresora de oficina.

El resto es orden interno: la misma fuente guardada tres veces, fuentes con todas sus letras cuando solo se usan unas pocas, partes que ya no usa ninguna página, instrucciones de dibujo escritas con más cifras de las que nadie puede ver. Ordenar eso no cuesta nada de calidad.

## Qué hace el control

- **Extremo izquierdo.** Solo el orden interno. Las imágenes se quedan como están y no se pierde nada.
- **A un cuarto.** Las imágenes conservan hasta 300 puntos por pulgada al tamaño con que se imprimen, y como mucho 2400 puntos de ancho, en JPEG de alta calidad. Las fuentes se recortan a las letras usadas.
- **El centro.** Hasta 220 puntos por pulgada y 1800 puntos de ancho. Bien para leer en pantalla y para impresión normal.
- **Tres cuartos.** Hasta 160 puntos por pulgada y 1400 puntos de ancho. Suficiente para leer en pantalla.
- **Extremo derecho.** Hasta 120 puntos por pulgada y 1100 puntos de ancho, con menos calidad. La letra pequeña de un escaneo puede costar de leer.

Cualquier punto intermedio también funciona, y la línea bajo el control dice lo que hace.

## Cuándo no ayuda

Algunos PDF ya son tan pequeños como pueden ser. Cuando incluso el extremo derecho ahorraría menos de un 2 %, la herramienta retira el control y explica por qué en una frase: por ejemplo, que el archivo no tiene fotos y es sobre todo texto y dibujos. Te quedas con el original.
