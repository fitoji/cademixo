# Motor headless — alcance y limitaciones

Prototipo de conformidad del Plan 007: un ejecutable Rust que responde el
contrato v1 (`load` y `simulate`) para el escenario PR1 y compara contra la
referencia de TypeScript paso por paso.

## Qué está cubierto

- `crates/engine-headless` lee una solicitud JSON por línea y escribe una
  respuesta por línea, conservando la revisión cargada entre pedidos.
- Portados: registro y geometría, bornes, red de cables, netlist, armado del
  circuito, solver de continuidad, detección de fallos, sentido de giro y
  sentido de la corriente.
- Paridad verificada: los siete pasos de `app/test/engine-parity/pr1-reference.json`
  (tres `load`, dos `simulate` y los dos controles negativos) coinciden con
  `TypeScriptEngine` en la respuesta completa.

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

- **Símbolos rotados.** Con orientación distinta de la identidad, el original
  acepta además la caja *dibujada* (necesita la tabla de símbolos). El prototipo
  usa sólo la caja declarada del registro. El escenario PR1 no tiene rotaciones;
  un plano con componentes girados puede diferir en los bornes.
- **Fallos con culpable.** `detect_faults` porta la detección completa de
  conflictos y los registros afectados, pero `culprit` y `shortNode` no están
  portados: sólo se calculan cuando ya hay un fallo, y el escenario de
  referencia no tiene ninguno. En un caso con fallo, esos dos campos saldrían
  `null` y la paridad fallaría de forma visible.
- **Alcance.** Esto cierra el caso PR1, no la paridad general del motor ni la
  sustitución del runtime en la UI. `Engine.buildCircuit` y los ayudantes
  síncronos de `App.tsx` siguen siendo los de TypeScript.

## Cómo se corre

```sh
node app/test/engine-parity/capture-pr1.ts        # regenera la referencia
cargo test --manifest-path crates/engine-headless/Cargo.toml
```

El test de paridad lanza el binario, reproduce cada sesión línea por línea y
compara la respuesta completa (ignorando el orden de claves del objeto JSON, no
el de los arrays).
