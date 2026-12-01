# Informe: componentes «3D» de CADe_SIMU V4

**Fecha**: 2026-12-01
**Alcance**: averiguar si los componentes 3D de CADe_SIMU se pueden obtener y
reutilizar en cadeMixo.

## Resumen ejecutivo

CADe **no tiene modelos 3D reales**. Lo que llama «componente 3D» es un dibujo
isométrico generado con GDI: el ejecutable no importa OpenGL ni Direct3D, y no
hay archivos STL/OBJ/3DS en la instalación. Lo que sí existe son **23 recursos
PE personalizados (tipo 241)** incrustados en el exe, con datos compactos e
indexados que describen esos dibujos.

Se pueden extraer los blobs, pero **no son mallas exportables**: para usarlos
habría que decodificar el formato indexado (tabla compartida de formas) o
capturar la vista 3D de CADe como imagen.

## Evidencia

### Cadenas del binario

`docs/re/cade-resource-strings.txt`:

| Línea | Cadena |
| ---: | --- |
| 39 | `Afficher le composant 3D` |
| 477 | `Display component 3D` |
| 543 | `Exibir componente 3D` |
| 1060 | `Símbolos 3D` |
| 1118 | `Symbolos 3D` |
| 1217 | `Visualiza 2D 3D anterior` |
| 1220 | `Visualiza componente 3D` |
| 1226 | `Visualizza componente 3D` |

### Dependencias

Inspección de imports del PE (REA `inspect_pe_imports`) sobre la copia en NTFS
`C:\Users\fitoj\AppData\Local\Temp\opencode\CADe_SIMU.exe` (SHA-256
`a5208930140862dd89bd01b1ee981fe0443235ccc9bf0119e7b2aee8f2fe8e91`):

- `KERNEL32.dll`, `USER32.dll`, `GDI32.dll`.
- **Sin** `opengl32.dll`, `glu32.dll`, `d3d*.dll`.

Conclusión: el render 3D es 2D con proyección isométrica dibujada con GDI.

### Archivos de la instalación

`E:\FP SISTEMAS\CADe_SIMU V4\`: `CADe_SIMU.exe`, `CADe_S1`, cuatro DLL del runtime
MFC/VC, un LNW y el subdirectorio `Nettoplcsim-S7o-v-1-1-0-0`. No hay recursos
3D externos.

### Recursos tipo 241

REA `inspect_pe_resources` sobre el mismo exe:

- Tipos de recurso presentes: 1 (cursor), 2 (bitmap, 262 entradas), 3 (icono),
  4 (menú), 5 (diálogo), 6 (cadena), 9 (aceleradores), 12, 14, 16 (versión) y
  **241 (personalizado, 23 entradas)**.
- Ids del tipo 241: `128, 159, 167, 171, 173, 175, 177, 179, 183, 187, 189,
  191, 193, 213, 215, 226, 228, 242, 269, 291, 292, 301, 307` — los mismos ids
  que los bitmaps 2D ya extraídos en `docs/re/bitmaps/`.

Extracción con P/Invoke de Windows (`LoadLibraryEx` con
`LOAD_LIBRARY_AS_DATAFILE`, `FindResource`, `LoadResource`, `LockResource`,
`SizeofResource`), pidiendo el tipo 241 por id. Los blobs quedaron en
`C:\Users\fitoj\AppData\Local\Temp\opencode\cadesimu-pruebas\res241\`.

Ejemplos de cabecera (hex):

| Id | Bytes | Inicio |
| ---: | ---: | --- |
| 128 | 80 | `01 00 11 00 0F 00 24 00 00 E1 01 E1 03 E1 07 E1` |
| 159 | 26 | `01 00 10 00 0F 00 09 00 11 80 12 80 13 80 14 80` |
| 167 | 56 | `01 00 10 00 0F 00 18 00 64 80 58 80 59 80 38 80` |
| 226 | 74 | `01 00 10 00 15 00 21 00 20 81 21 81 22 81 23 81` |

Patrón observado (inferencia): `01 00` (versión) + tres campos de 16 bits
(p. ej. `17/15/36`, `16/15/9`) + una lista de índices de 16 bits con bits altos
(`0x80xx`, `0xE1xx`, `0x81xx`). Los valores altos parecen apuntar a una tabla
compartida de vértices/formas, no ser coordenadas.

## Qué se puede hacer

| Opción | Resultado |
| --- | --- |
| Exportar mallas 3D (STL/OBJ/glTF) | **No**: CADe no las tiene |
| Extraer los blobs tipo 241 | **Sí**, ya están en `res241/` |
| Reconstruir el dibujo isométrico | Pendiente: hay que decodificar la tabla indexada con REA/Ghidra |
| Usar la vista 3D como referencia visual | Posible capturando la GUI de CADe (sujeto a los problemas de foco de la automatización) |

## Limitaciones

- No se verificó visualmente el menú «Visualiza componente 3D»: los intentos de
  automatización de GUI seguían enviando los clics a OpenCode en vez de CADe.
- La interpretación de los campos de 16 bits es una **inferencia** por el patrón
  de los blobs; no está confirmada contra el código que los lee.
- No se identificó la tabla compartida de formas a la que apuntan los índices.

## Extracción realizada (2026-12-01, segundo intento)

Los 23 blobs se extrajeron con P/Invoke y se versionaron en
`docs/re/cadesimu-3d/` (junto con `decoded.json`, 24 archivos / 13,6 KB).

Estructura confirmada:

- `[u16 version=1, u16 cellW, u16 cellH, u16 count]`, seguido de `count` tokens
  de 16 bits. Los `0x0000` separan grupos dentro de la lista.
- Correlación con los bitmaps 2D del mismo id: el ancho del bitmap dividido por
  `cellW` da el número de celdas, que coincide con `count` o con el número de
  tokens. Ejemplos:
  - id 159: bitmap `144x15` → 9 celdas de `16x15`; cabecera `[1,16,15,9]` y 9
    tokens (`0x8011`…`0x8019`).
  - id 171: bitmap `272x15` → 17 celdas de `16x15`; cabecera `[1,16,15,17]` y
    17 tokens.
  - id 128: bitmap `493x15` → 29 celdas de `17x15`; cabecera `[1,17,15,36]` y
    36 tokens (algunas celdas tienen más de un token).
- Los tokens agrupan en familias por byte alto (`0x80`, `0x81`, `0x82`, `0xE1`)
  con un índice en el byte bajo. Parecen índices a una tabla compartida de
  primitivas; es una **inferencia aún no confirmada**.

Intento de localizar el lector con Ghidra: hay un único `PUSH 0xf1` en código,
en el VA `0x894a66` dentro de `FUN_00894a30`. Esa función inicializa 20 entradas
con un id de control 241 y parece código de diálogo, **no** el lector de recursos
de tipo 241. No se identificó la tabla de formas; la copia de los blobs en
`.rsrc` (VA `0x2a8bb90`) es sólo otra copia de los recursos, no código.

## Próximo paso

Localizar el código que lee el tipo 241 vía la API de recursos de MFC
(`MFC42D.DLL` se importa por ordinal; 467 entradas) y seguir los índices hasta
la tabla de primitivas. Con eso se podría reconstruir el dibujo isométrico y
decidir si conviene llevarlo a cadeMixo como SVG (mismo enfoque que los bitmaps
2D ya documentados).
