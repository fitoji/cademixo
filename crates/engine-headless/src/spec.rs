//! Semántica por código de componente, portada de `app/src/model/component-spec.ts`.
//!
//! Misma tabla por rangos y excepciones: el prototipo no inventa kinds ni
//! polaridades. Los códigos sin semántica reciben `unknown`.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SimKind {
    Coil,
    Contact,
    PushButton,
    Selector,
    Changeover,
    Lamp,
    Thermal,
    Fuse,
    Motor,
    Terminal,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Timer {
    On,
    Off,
    Both,
}

#[derive(Debug, Clone, Copy)]
pub struct ComponentSpec {
    pub kind: SimKind,
    pub rest_closed: bool,
    pub pressable: bool,
    pub momentary: bool,
    pub protection: bool,
    pub timer: Option<Timer>,
    pub latching: bool,
    pub color_slot: bool,
}

const UNKNOWN: ComponentSpec = ComponentSpec {
    kind: SimKind::Unknown,
    rest_closed: false,
    pressable: false,
    momentary: false,
    protection: false,
    timer: None,
    latching: false,
    color_slot: false,
};

const fn spec(kind: SimKind) -> ComponentSpec {
    ComponentSpec {
        kind,
        rest_closed: false,
        pressable: false,
        momentary: false,
        protection: false,
        timer: None,
        latching: false,
        color_slot: false,
    }
}

/// Tabla por rangos y excepciones, igual que `buildTable()` en TypeScript.
pub fn spec_of(code: i64) -> ComponentSpec {
    // Motores.
    if (1000..=1010).contains(&code) || code == 10508 || code == 10509 {
        return spec(SimKind::Motor);
    }
    // Borneras y símbolos de alimentación.
    if (3000..=3999).contains(&code) {
        return spec(SimKind::Terminal);
    }
    // Protecciones: fusibles, automáticos, disyuntores y diferenciales.
    if (6000..=6999).contains(&code) {
        if code == 6007 {
            return ComponentSpec { kind: SimKind::Thermal, protection: true, ..spec(SimKind::Thermal) };
        }
        return ComponentSpec { protection: true, ..spec(SimKind::Fuse) };
    }
    if code == 8017 {
        return ComponentSpec {
            kind: SimKind::Thermal,
            rest_closed: true,
            protection: true,
            ..spec(SimKind::Thermal)
        };
    }
    // Contactos.
    match code {
        7000 | 2001 | 2002 | 2006 => return spec(SimKind::Contact),
        7001 => return ComponentSpec { rest_closed: true, ..spec(SimKind::Contact) },
        8018 => return spec(SimKind::Changeover),
        _ => {}
    }
    // Contactos temporizados.
    if (7004..=7015).contains(&code) {
        let timer = if code <= 7007 {
            Timer::On
        } else if code <= 7011 {
            Timer::Off
        } else {
            Timer::Both
        };
        return ComponentSpec {
            kind: SimKind::Contact,
            rest_closed: matches!(code, 7005 | 7009 | 7013),
            timer: Some(timer),
            ..spec(SimKind::Contact)
        };
    }
    // Pulsadores e interruptores.
    if (8000..=8011).contains(&code) {
        return ComponentSpec {
            kind: SimKind::PushButton,
            rest_closed: matches!(code, 8001 | 8005 | 8009),
            pressable: true,
            momentary: code <= 8007,
            ..spec(SimKind::PushButton)
        };
    }
    if code == 8100 {
        return ComponentSpec { pressable: true, ..spec(SimKind::PushButton) };
    }
    // Selectores y finales de carrera.
    if (8012..=8015).contains(&code) {
        return ComponentSpec {
            kind: SimKind::Selector,
            rest_closed: matches!(code, 8013 | 8015),
            pressable: true,
            ..spec(SimKind::Selector)
        };
    }
    // Señalización óptica.
    match code {
        8016 => return spec(SimKind::Lamp),
        8101 | 8102 | 8103 | 9008 | 9009 => {
            return ComponentSpec { color_slot: true, ..spec(SimKind::Lamp) }
        }
        _ => {}
    }
    // Bobinas.
    match code {
        9000 | 9003 | 7018 => return spec(SimKind::Coil),
        9001 => return ComponentSpec { latching: true, ..spec(SimKind::Coil) },
        9004 => return ComponentSpec { timer: Some(Timer::On), ..spec(SimKind::Coil) },
        9005 => return ComponentSpec { timer: Some(Timer::Off), ..spec(SimKind::Coil) },
        9006 | 9007 => return ComponentSpec { timer: Some(Timer::Both), ..spec(SimKind::Coil) },
        _ => {}
    }
    UNKNOWN
}
