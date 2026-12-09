---
source: 2b36e1abfa9f
updated: 2026-12-07
steps:
  - title: Pega o abre tu JSON
    text: Pégalo en el cuadro de la izquierda, suelta un archivo en cualquier parte de la página, o pulsa Abrir archivo.
  - title: Elige Formatear o Compactar
    text: Formatear reparte los datos en líneas para que puedas leerlos. Compactar quita todos los espacios para que ocupe lo menos posible.
  - title: Copia o descarga el resultado
    text: El cuadro de la derecha se actualiza mientras escribes. Cópialo o guárdalo como archivo.
goodToKnow:
  - Los números se copian carácter a carácter. Un identificador como 12345678901234567890 sale exactamente como entró.
  - Se mantiene el orden de las claves. Una clave que aparece dos veces en un objeto se mantiene dos veces, y se avisa.
  - Solo cambian los espacios y los saltos de línea. El texto, los escapes como é y formas de escribir como 1.0 o 1E+2 quedan tal como estaban.
  - El JSON roto se explica con su línea y columna, con palabras sencillas.
  - Los comentarios, las comillas simples, las claves sin comillas y una coma tras la última entrada se pueden arreglar con un solo toque.
  - Una entrada de más de unos 1,5 MB se procesa al pulsar Formatear o Compactar, no con cada tecla.
questions:
  - q: ¿Se envía mi JSON a un servidor?
    a: No. El formateo se hace en tu propio dispositivo, dentro de tu navegador. UseThisKit nunca recibe lo que pegas. Puedes comprobarlo tú mismo activando el modo avión. El formateador sigue funcionando.
  - q: ¿Por qué otros formateadores cambian mis números grandes?
    a: La mayoría lee tu JSON como números de JavaScript y lo vuelve a escribir. Un número de JavaScript guarda entre 15 y 17 cifras, más o menos, así que un identificador más largo o un importe preciso se redondea sin avisar. UseThisKit nunca convierte un número. Copia las cifras que escribiste.
  - q: ¿Comprueba que mi JSON es válido?
    a: Sí. Sigue el estándar JSON al pie de la letra y te dice la línea y la columna del primer problema. Se ha comprobado con los 318 archivos del JSONTestSuite público.
  - q: ¿Puede arreglar un JSON roto?
    a: Puede arreglar los errores más habituales, como comentarios, comillas simples, claves sin comillas, True y None al estilo de Python, y una coma tras la última entrada. Te enseña lo que va a cambiar antes de que aceptes. No intenta adivinar nada más.
  - q: ¿Es seguro para claves de API, tokens y datos de clientes?
    a: Los datos se procesan en tu dispositivo y nunca se suben. Recuerda que lo que copias se queda en tu portapapeles, y que un archivo que descargas es un archivo normal en tu dispositivo.
tested: Comprobado con los 318 archivos del JSONTestSuite público. Todos los que deben aceptarse se aceptan, todos los que deben rechazarse se rechazan, y ninguno de los demás provoca un fallo.
---

## Un formateador que no toca tus datos

Casi todo el mundo usa un formateador de JSON para leer algo: una respuesta de una API, una línea de un registro, un archivo de configuración. Lo único que un formateador nunca debe hacer es cambiar lo que te muestra. Muchos lo hacen sin decirlo.

La causa habitual son los números grandes. Un identificador de una base de datos, un identificador de Twitter o Discord, un importe en la unidad más pequeña de una moneda o una medida precisa pueden tener más cifras de las que cabe en un número de JavaScript. Un formateador que lee el JSON en memoria y lo vuelve a escribir redondea esos valores. `12345678901234567890` pasa a ser `12345678901234567000`, y nadie te avisa.

UseThisKit trabaja sobre el propio texto. Recorre tu JSON pieza a pieza, comprueba que cada pieza está permitida donde está, y copia cada número y cada texto exactamente como estaba escrito. Solo cambian los espacios y los saltos de línea entre ellos. Cuando tus datos tienen números que otras herramientas habrían redondeado, UseThisKit te dice cuántos ha mantenido exactos.

## Cuando el JSON está roto

Recibes la línea, la columna y una frase sencilla, por ejemplo «Hay una coma antes de este } de cierre». Pulsa **Ir a la línea** para saltar allí. Si el problema es uno de los habituales, **Arréglalo por mí** lo repara y enumera lo que ha cambiado.
