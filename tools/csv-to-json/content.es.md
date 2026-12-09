---
source: 28b7a463a564
updated: 2026-12-08
steps:
  - title: Pega o abre tu tabla
    text: Pega el CSV en el cuadro de la izquierda, suelta un archivo en cualquier parte de la página, o pulsa Abrir archivo. Para ir en el otro sentido, elige JSON a CSV.
  - title: Revisa las dos opciones
    text: Indica si la primera fila tiene los nombres de las columnas, y si los números simples deben convertirse en números.
  - title: Copia o descarga el resultado
    text: El cuadro de la derecha se actualiza mientras escribes. Cópialo o guárdalo como archivo.
goodToKnow:
  - Una celda solo se convierte en número cuando el número se vuelve a escribir exactamente igual. Así, 42 y 4.5 pasan a ser números, y 007, 4.50, un teléfono y un identificador de 20 cifras se quedan como texto.
  - Las comas, los puntos y coma, los tabuladores y las barras verticales se entienden todos como separadores. El que se usa se deduce de la primera línea.
  - Las celdas entre comillas pueden contener el separador, saltos de línea y comillas.
  - Una columna sin nombre se llama «column 3», y a un nombre usado dos veces se le añade «(2)». La herramienta te avisa cuando ha tenido que hacerlo.
  - De JSON a CSV, los números se copian tal como estaban escritos. Una lista o un registro dentro de una celda se mantiene como texto JSON, porque una celda de una tabla no puede contenerlo.
  - Una entrada de más de unos 1,5 MB se procesa al pulsar el botón, no con cada tecla.
questions:
  - q: ¿Se envían mis datos a un servidor?
    a: No. La conversión se hace en tu propio dispositivo, dentro de tu navegador. UseThisKit nunca recibe lo que pegas. Puedes comprobarlo tú mismo activando el modo avión. La herramienta sigue funcionando.
  - q: ¿Por qué otros conversores cambian mis códigos e identificadores?
    a: Convierten en número todo lo que está hecho de cifras. Un número no puede tener un cero delante, así que el código postal 01234 pasa a ser 1234, y solo guarda unas 15 cifras, así que un identificador largo se redondea. Esta herramienta deja esas celdas como texto.
  - q: Mi archivo usa punto y coma. ¿Funciona?
    a: Sí. Las hojas de cálculo de muchos países exportan con punto y coma, porque allí la coma se usa en los precios. La herramienta lo detecta y dice qué separador ha encontrado.
  - q: ¿Puedo abrir en Excel o Google Sheets el CSV que crea?
    a: Sí. Es un CSV normal con comas. Ten en cuenta que una hoja de cálculo puede quitar ella misma los ceros iniciales al abrir cualquier CSV. Eso pasa en la hoja de cálculo, no en el archivo.
tested: Comprobado con pruebas unitarias sobre tablas inventadas, incluidas celdas entre comillas con comas, saltos de línea y comillas, cuatro tipos de separador, filas cortas y largas, nombres de columna repetidos, y una tabla que pasa a JSON y vuelve sin cambios. No probado con exportaciones de hojas de cálculo reales, ni con archivos en codificaciones antiguas como Windows-1252.
---

## Una tabla y una lista de registros son lo mismo

Un archivo CSV es una tabla: una línea por fila, con un separador entre las celdas. JSON guarda la misma información como una lista de registros, cada uno con valores con nombre. Los programas y los servicios web suelen querer JSON. Las personas y las hojas de cálculo suelen tener CSV.

Convertir entre los dos es sencillo, y aun así suele salir mal de una manera concreta.

## Lo que sale mal

La mayoría de los conversores miran cada celda y, si está hecha de cifras, la convierten en número. Eso estropea sin avisar todo lo que solo parece un número: un código postal que empieza por cero, un código de producto, un teléfono, una referencia bancaria, un identificador largo.

Esta herramienta solo convierte una celda en número cuando no se pierde nada al hacerlo. Todo lo demás se queda como texto, y te dice cuántas celdas ha dejado como texto por ese motivo. También puedes desactivar la conversión y dejar todas las celdas como texto.

## El otro sentido

De JSON a CSV toma una lista de registros y crea una columna por cada nombre que encuentra, en el orden en que aparecen por primera vez. Un registro al que le falta un nombre deja esa celda vacía.
