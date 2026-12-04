/**
 * Zumbido del motor (S10): la parte pura decide el nivel 0..1 a partir de la
 * cantidad de motores energizados, del estado de la corrida y de los ajustes.
 *
 * Sin DOM: el módulo se importa entero —no crea ningún nodo de audio hasta que
 * hay un gesto real— y sólo se testea la función pura, que es la que manda.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  BACKGROUND_FILTER_HZ,
  FILTER_HZ,
  humFilterHz,
  humLevel,
  type HumInput,
} from '../src/ui/motor-hum.ts';

/** Un frame que sí suena: un motor energizado, simulación andando y sonido prendido. */
function frame(patch: Partial<HumInput> = {}): HumInput {
  return {
    motoresEnergizados: 1,
    simulando: true,
    fondo: false,
    oculta: false,
    ajustes: { silenciado: false, sonidoMotor: true },
    ...patch,
  };
}

test('sin motores energizados el zumbido no suena', () => {
  assert.equal(humLevel(frame({ motoresEnergizados: 0 })), 0);
  assert.equal(humLevel(frame({ motoresEnergizados: -2 })), 0);
});

test('el nivel crece con la cantidad de motores y se queda en el techo de 3', () => {
  const uno = humLevel(frame({ motoresEnergizados: 1 }));
  const dos = humLevel(frame({ motoresEnergizados: 2 }));
  const tres = humLevel(frame({ motoresEnergizados: 3 }));
  const seis = humLevel(frame({ motoresEnergizados: 6 }));

  assert.ok(uno > 0 && uno < 1, `un motor tiene que sonar por debajo del techo: ${uno}`);
  assert.ok(dos > uno, 'dos motores suenan más que uno');
  assert.ok(tres > dos, 'tres motores suenan más que dos');
  assert.equal(seis, tres, 'a partir de 3 el nivel no sube más');
  assert.equal(tres, 1, 'el techo es el nivel máximo');
});

test('los cinco cortes de S10 devuelven 0', () => {
  // 1. sin motores energizados
  assert.equal(humLevel(frame({ motoresEnergizados: 0 })), 0);
  // 2. simulación detenida
  assert.equal(humLevel(frame({ simulando: false })), 0);
  // 3. mute maestro de la barra
  assert.equal(humLevel(frame({ ajustes: { silenciado: true, sonidoMotor: true } })), 0);
  // 4. «Sonido del motor» apagado a mano
  assert.equal(humLevel(frame({ ajustes: { silenciado: false, sonidoMotor: false } })), 0);
  // 5. pestaña oculta
  assert.equal(humLevel(frame({ oculta: true })), 0);

  // Con el techo de motores los cortes mandan igual.
  assert.equal(humLevel(frame({ motoresEnergizados: 6, oculta: true })), 0);
  assert.equal(humLevel(frame({ motoresEnergizados: 6, simulando: false })), 0);
  assert.equal(humLevel(frame({ motoresEnergizados: 6, ajustes: { silenciado: true, sonidoMotor: true } })), 0);
});

test('la función no muta su entrada', () => {
  const entrada: HumInput = {
    motoresEnergizados: 4,
    simulando: true,
    fondo: false,
    oculta: false,
    ajustes: { silenciado: false, sonidoMotor: true },
  };
  const copia = structuredClone(entrada);

  humLevel(entrada);
  humLevel({ ...entrada, oculta: true });
  humLevel({ ...entrada, fondo: true });
  humLevel({ ...entrada, ajustes: { silenciado: true, sonidoMotor: false } });

  assert.deepEqual(entrada, copia);
  assert.deepEqual(entrada.ajustes, { silenciado: false, sonidoMotor: true });
});

/**
 * El dueño de la corrida en otra pestaña: el zumbido no se calla, pasa a
 * segundo plano. Son tres cosas a la vez —sigue sonando, suena más bajo y
 * suena más opaco—, así que cada una tiene su test.
 */
test('el primer plano no cambia: mismos niveles y mismo corte que antes', () => {
  assert.equal(humLevel(frame({ motoresEnergizados: 0 })), 0);
  assert.equal(humLevel(frame({ motoresEnergizados: 1, fondo: false })), 0.5);
  assert.equal(humLevel(frame({ motoresEnergizados: 2, fondo: false })), 0.8);
  assert.equal(humLevel(frame({ motoresEnergizados: 3, fondo: false })), 1);
  assert.equal(humFilterHz(false), FILTER_HZ);
  assert.equal(FILTER_HZ, 1200, 'el pasabajos de primer plano es el que ya estaba');
});

test('el frame de fondo suena, pero por debajo del primer plano', () => {
  for (const motores of [1, 2, 3, 6]) {
    const frente = humLevel(frame({ motoresEnergizados: motores, fondo: false }));
    const fondo = humLevel(frame({ motoresEnergizados: motores, fondo: true }));

    assert.ok(fondo > 0, `${motores} motores de fondo tienen que sonar: ${fondo}`);
    assert.ok(
      fondo <= frente / 2,
      `${motores} motores de fondo tienen que oírse bastante más bajo: ${fondo} contra ${frente}`,
    );
  }
  // El techo de motores sigue mandando en el fondo: no crece sin límite.
  assert.equal(
    humLevel(frame({ motoresEnergizados: 6, fondo: true })),
    humLevel(frame({ motoresEnergizados: 3, fondo: true })),
  );
});

test('el frame de fondo está apagado: el filtro baja el corte, no lo cierra', () => {
  assert.equal(humFilterHz(true), BACKGROUND_FILTER_HZ);
  assert.ok(
    BACKGROUND_FILTER_HZ <= FILTER_HZ / 2,
    `el corte de fondo tiene que leerse detrás: ${BACKGROUND_FILTER_HZ} contra ${FILTER_HZ}`,
  );
  assert.ok(BACKGROUND_FILTER_HZ >= FILTER_HZ / 8, 'y no tan bajo como para no oírse');
});

test('los cortes callan también el zumbido de fondo', () => {
  const fondo = { fondo: true } as const;
  assert.equal(humLevel(frame({ motoresEnergizados: 0, ...fondo })), 0);
  assert.equal(humLevel(frame({ simulando: false, ...fondo })), 0);
  assert.equal(humLevel(frame({ ajustes: { silenciado: true, sonidoMotor: true }, ...fondo })), 0);
  assert.equal(humLevel(frame({ ajustes: { silenciado: false, sonidoMotor: false }, ...fondo })), 0);
  assert.equal(humLevel(frame({ oculta: true, ...fondo })), 0);
  assert.equal(humLevel(frame({ motoresEnergizados: 6, oculta: true, ...fondo })), 0);
});
