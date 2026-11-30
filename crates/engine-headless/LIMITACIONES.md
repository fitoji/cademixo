# Motor headless — alcance y limitaciones

Prototipo de conformidad del Plan 007: un ejecutable Rust que responde el
contrato v1 (`load` y `simulate`) para dos escenarios y compara contra las
referencias de TypeScript paso por paso.

## Qué está cubierto

- `crates/engine-headless` lee una solicitud JSON por línea y escribe una
  respuesta por línea, conservando la revisión cargada entre pedidos.
- Portados: registro y geometría, bornes, red de cables, netlist, armado del
  circuito, solver de continuidad, detección de fallos, sentido de giro y
  sentido de la corriente.
- Paridad verificada en tres referencias, siempre con la respuesta completa:
  - `app/test/engine-parity/pr1-reference.json`: siete pasos (tres `load`, dos
    `simulate` y los dos controles negativos).
  - `app/test/engine-parity/fault-reference.json`: un fallo real de
    `short-cross-test.cad`, con `culprit` y `shortNode` no nulos.
  - `app/test/engine-parity/rotated-reference.json`: un símbolo girado 90° con
    un extremo de cable dentro de la caja dibujada y fuera de la declarada.

## Detalles de orden de inserción

Dos comportamientos dependen del orden en que se insertan las estructuras en
TypeScript, y el port los conserva con vectores de orden explícitos:

1. **Numeración de redes.** `buildNetlist` numera recorriendo primero los nodos
   de la red y después los tramos, en el orden de sus `Map`. Si se recorriera un
   `HashMap`, los ids de red —y con ellos `supply` y los bornes de cada
   dispositivo— cambiarían entre corridas. `network.rs` guarda `order` y
   `seg_order` para reproducir ese recorrido.
2. **Elección de la red de alimentación.** Los grupos de fase y retorno eligen
   el **primer** net insertado (no el menor), y `supplyNetOf` desempata por el
   primero que aparece. `circuit.rs` mantiene el orden de inserción además de la
   pertenencia, y `flow.rs` siembra en el mismo orden.

## Limitaciones conocidas

- **Símbolos rotados.** Portada la caja dibujada: con orientación se mide sobre
  el tamaño canónico del símbolo y se transforma alrededor de su centro, y los
  bornes aceptan la caja dibujada y la declarada. La tabla de tamaños
  (`src/symbols.rs`) se genera desde `app/src/symbols/library.ts`; un código sin
  entrada cae a la caja declarada, igual que el original cuando el símbolo no
  declara tamaño.
- **Fallos.** La detección, el culpable y el nodo del corto están portados y
  cubiertos por la referencia de fallo, donde `culprit` y `shortNode` no son
  nulos. La variante `shortNode: null` (corto que existe sólo por un polo
  cerrado) **no está verificada**: no hay fixture que la ejercite.
- **Alcance.** Esto cubre dos escenarios —el PR1 y el corto de
  `short-cross-test.cad`— con paridad de la respuesta JSON completa. No es
  paridad general del motor ni la sustitución del runtime en la UI.
  `Engine.buildCircuit` y los ayudantes síncronos de `App.tsx` siguen siendo los
  de TypeScript.

## Cómo se corre

```sh
node app/test/engine-parity/capture-pr1.ts        # referencia del PR1
node app/test/engine-parity/capture-fault.ts      # referencia del fallo
node app/test/engine-parity/capture-rotated.ts    # referencia del símbolo rotado
cargo test --manifest-path crates/engine-headless/Cargo.toml
```

Las coordenadas del nodo del corto se emiten como enteros cuando no tienen
decimales, igual que JavaScript: `39` y no `39.0`.

El test de paridad lanza el binario, reproduce cada sesión línea por línea y
compara la respuesta completa (ignorando el orden de claves del objeto JSON, no
el de los arrays).
