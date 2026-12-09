---
source: 03ef81a5f92a
updated: 2026-12-07
steps:
  - title: Elige un país
    text: La herramienta empieza con el país que sugiere la zona horaria de tu dispositivo. Cámbialo si tu pasaporte es de otro sitio. Muestra el tamaño que pide ese país, lo grande que debe verse la cabeza y el color de fondo que quiere.
  - title: Elige una foto y coloca el marco
    text: Arrastra el marco sobre tu cara y hazlo más grande o más pequeño hasta que lo alto de tu cabeza toque la línea de arriba y tu barbilla quede en la franja sombreada.
  - title: Guarda la foto o una hoja para imprimir
    text: Descarga la foto sola para un formulario en línea, o una hoja de hasta ocho copias en papel fotográfico estándar de 4 × 6 pulgadas (10 × 15 cm) para imprimirla en una tienda de fotos o un quiosco. Un pequeño dibujo muestra cómo se colocan las copias.
goodToKnow:
  - La herramienta ajusta el tamaño que pide un país. Es la oficina de pasaportes la que decide si acepta una foto, y también mira la luz, la expresión, la nitidez y el fondo.
  - Esta herramienta no cambia el fondo. Hazte la foto delante de una pared lisa del color que pide tu país.
  - La foto nunca se hace más grande de lo que permite tu imagen. Si la parte del marco tiene muy pocos puntos, la herramienta lo dice.
  - La foto sola se guarda como JPG a 600 puntos por pulgada, la calidad de impresión que piden las indicaciones de Alemania. La foto sola de India se guarda a los 630 × 810 puntos que pide su formulario en línea, y su hoja para imprimir a 35 × 45 mm.
  - Imprime la hoja a tamaño real. No elijas «ajustar a la página» ni ampliar sin bordes, o las copias no tendrán el tamaño correcto.
  - Seis fotos de Estados Unidos de 2 × 2 pulgadas llenan una hoja de 4 × 6 pulgadas solo si se tocan entre sí y con los bordes del papel, así que esa hoja no tiene margen blanco. Una impresión que recorta los bordes quita un poco a las copias de fuera.
  - Las líneas de la guía de la cabeza salen del tamaño de cabeza de cada país. Cuando un país no indica el espacio por encima de la cabeza, la herramienta coloca ella misma la línea de arriba.
  - La página oficial de Rusia no da un tamaño de cabeza, así que para Rusia no se dibuja guía de la cabeza.
  - El país del principio se deduce en tu dispositivo a partir de su zona horaria, o si no de su idioma. No se pide tu ubicación y no se consulta nada. Si ninguno coincide con un país de aquí, empieza con Estados Unidos.
questions:
  - q: ¿Se sube mi foto?
    a: No. Se abre y se recorta en tu propio dispositivo, dentro de tu navegador. UseThisKit nunca la recibe. Puedes comprobarlo activando el modo avión. La herramienta sigue funcionando.
  - q: ¿Me aceptarán la foto?
    a: Solo la oficina de pasaportes puede decirlo. Esta herramienta solo hace que el tamaño y el encuadre coincidan con lo que pide la página oficial del país. La luz, la expresión, las gafas, las sombras y el fondo dependen de ti.
  - q: ¿Puede poner mi fondo en blanco?
    a: Todavía no. Cambiar el fondo necesita un programa que reconozca a las personas, y esta herramienta no lo tiene. Ponte delante de una pared lisa del color correcto.
  - q: ¿De dónde salen los tamaños?
    a: De la página o el documento oficial de cada gobierno, que aparecen abajo con la fecha en que se leyeron. Las normas cambian, así que consulta esa página antes de hacer la solicitud.
  - q: ¿Necesito una foto impresa para un pasaporte indio?
    a: No en un Passport Seva Kendra, donde se hace la foto. Donde pidan una impresa, el folleto de Passport Seva de India indica 4,5 × 3,5 cm en color sobre fondo blanco liso, impresa en papel fotográfico. No se acepta una impresión de ordenador, así que lleva la hoja a una tienda de fotos.
tested: Los tamaños, la guía de la cabeza y la disposición de la hoja salen de cálculos comprobados con pruebas unitarias. En pruebas en el navegador con una imagen inventada, una foto del Reino Unido salió de 827 × 1063 puntos marcada a 600 puntos por pulgada, una de India de 630 × 810 con una hoja de ocho copias, y una de Estados Unidos de 1200 × 1200. Una hoja del Reino Unido salió del tamaño del papel de 4 × 6 pulgadas con ocho copias donde debían estar. Una hoja de Estados Unidos tenía seis copias pegadas a los bordes. El país elegido al empezar se comprobó en navegadores configurados en Londres, Nueva York y Nueva Zelanda. No probado con caras reales, fotos reales de móvil ni una impresora real, y ninguna oficina de pasaportes ha visto un resultado.
---

## Una foto de pasaporte es sobre todo cuestión de tamaño

Cada país dice qué tamaño debe tener su foto de pasaporte y cuánto debe ocupar la cabeza. Una foto del móvil tiene la forma equivocada y la cabeza al tamaño equivocado. Las tiendas de fotos lo arreglan recortando la foto con un marco. Esta herramienta hace lo mismo, en tu propio dispositivo.

## Los países, y de dónde salen sus tamaños

Cada número de esta herramienta se leyó en la página o el documento oficial del gobierno el 7 de diciembre de 2026.

- **Francia**: 35 × 45 mm, cara de 32 a 36 mm desde la barbilla hasta lo alto de la cabeza, fondo liso y claro, no blanco. [service-public.gouv.fr](https://www.service-public.gouv.fr/particuliers/vosdroits/F10619)
- **Alemania**: 35 × 45 mm, cara de 32 a 36 mm, fondo liso y claro, mejor gris neutro. [Embajada de Alemania en Praga, hoja informativa](https://prag.diplo.de/resource/blob/1315478/704d3ac103ac48e10599ce1a13b2b5e5/anforderungen-passfotos-dld-data.pdf)
- **India**: un archivo de foto de 630 × 810 puntos para el formulario en línea, la cara del 80 al 85 % de la foto, fondo blanco. [Alta Comisión de India en Gaborone, aviso sobre Passport Seva 2.0](https://www.hcigaborone.gov.in/docs/1764218847Notice%20_%20New%20ICAO-Guidelines.pdf). Impresa: 4,5 × 3,5 cm en color, fondo blanco liso, en papel fotográfico, no necesaria en un Passport Seva Kendra. [Folleto de instrucciones de Passport Seva](https://www.passportindia.gov.in/AppOnlineProject/pdf/ApplicationformInstructionBooklet-V3.0.pdf)
- **Japón**: 35 × 45 mm, cabeza de 32 a 36 mm, de 2 a 6 mm por encima de la cabeza, fondo liso sin sombras. [Ministerio de Asuntos Exteriores de Japón](https://www.mofa.go.jp/mofaj/toko/passport/ic_photo.html)
- **Rusia**: 35 × 45 mm, fondo blanco. No se indica tamaño de cabeza. [Gosuslugi](https://www.gosuslugi.ru/help/faq/foreign_passport/100304)
- **Reino Unido**: 35 × 45 mm, cabeza de 29 a 34 mm, fondo liso crema o gris claro. [GOV.UK](https://www.gov.uk/photos-for-passports/photo-requirements)
- **Estados Unidos**: 2 × 2 pulgadas, cabeza de 1 a 1 3/8 pulgadas, fondo liso blanco o blanco roto. [travel.state.gov](https://travel.state.gov/content/travel/en/passports/how-apply/photos.html)

Otros países del espacio Schengen suelen usar también 35 × 45 mm, pero esta herramienta solo incluye los países cuyas páginas oficiales se pudieron leer.

## Lo que no hace

No cambia el fondo, no arregla la luz ni revisa tu expresión. No juzga si una foto será aceptada, porque eso solo lo puede decidir la oficina de pasaportes.
