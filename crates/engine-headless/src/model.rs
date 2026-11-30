//! Registro del documento tal como viaja en el contrato v1.
//!
//! Sólo se modela lo que el motor necesita para armar el circuito: identidad,
//! código, tipo, bornes declarados, hoja y geometría. La orientación se lee
//! pero, como el escenario de referencia no la usa, el prototipo trabaja con la
//! caja declarada (ver `LIMITACIONES.md`).

use serde_json::Value;

pub const GEOM_X: usize = 8;
pub const GEOM_Y: usize = 9;
pub const GEOM_X2: usize = 10;
pub const GEOM_Y2: usize = 11;
pub const GEOM_WIDTH: usize = 14;
pub const GEOM_HEIGHT: usize = 15;
pub const GEOM_TRANSFORM: usize = 17;
pub const CABLE_NUMBER_INDEX: usize = 21;

#[derive(Debug, Clone, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WirePoints {
    pub x1: f64,
    pub y1: f64,
    pub x2: f64,
    pub y2: f64,
}

#[derive(Debug, Clone)]
pub struct Record {
    pub id: i64,
    pub code: i64,
    pub kind: String,
    pub designator: String,
    pub pins: Vec<String>,
    pub sheet: i64,
    pub geometry: Vec<f64>,
}

impl Record {
    pub fn from_json(value: &Value) -> Option<Self> {
        let geometry = value
            .get("geometry")?
            .as_array()?
            .iter()
            .map(|n| n.as_f64().unwrap_or(0.0))
            .collect::<Vec<f64>>();
        Some(Record {
            id: value.get("id")?.as_i64()?,
            code: value.get("code")?.as_i64()?,
            kind: value.get("kind")?.as_str()?.to_string(),
            designator: value
                .get("designator")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string(),
            pins: value
                .get("pins")
                .and_then(Value::as_array)
                .map(|pins| {
                    pins.iter()
                        .filter_map(|pin| pin.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default(),
            sheet: value.get("sheet").and_then(Value::as_i64).unwrap_or(0),
            geometry,
        })
    }

    pub fn is_component(&self) -> bool {
        self.kind == "component"
    }

    pub fn is_connection(&self) -> bool {
        self.kind == "connection"
    }

    fn geom(&self, index: usize) -> Option<f64> {
        self.geometry.get(index).copied().filter(|n| n.is_finite())
    }

    /// Puntos de un tramo de cable; `None` si no es un tramo con longitud.
    pub fn wire_points(&self) -> Option<WirePoints> {
        if !self.is_connection() {
            return None;
        }
        let (x1, y1, x2, y2) = (
            self.geom(GEOM_X)?,
            self.geom(GEOM_Y)?,
            self.geom(GEOM_X2)?,
            self.geom(GEOM_Y2)?,
        );
        if x1 == x2 && y1 == y2 {
            return None;
        }
        Some(WirePoints { x1, y1, x2, y2 })
    }

    /// Caja declarada del componente: origen y tamaño.
    pub fn declared_box(&self) -> Option<(f64, f64, f64, f64)> {
        let x = self.geom(GEOM_X)?;
        let y = self.geom(GEOM_Y)?;
        let width = self.geom(GEOM_WIDTH)?;
        let height = self.geom(GEOM_HEIGHT)?;
        if width <= 0.0 || height <= 0.0 {
            return None;
        }
        Some((x, y, width, height))
    }

    /// La orientación no es identidad: el prototipo no modela la caja dibujada.
    pub fn has_transform(&self) -> bool {
        self.geom(GEOM_TRANSFORM).is_some_and(|t| t != 0.0)
    }

    pub fn cable_number(&self) -> i64 {
        self.geom(CABLE_NUMBER_INDEX).unwrap_or(0.0) as i64
    }
}

/// Clave de red: la hoja forma parte de la identidad del punto.
pub fn net_key(sheet: i64, x: f64, y: f64) -> String {
    format!("{sheet}|{}", xy_key(x, y))
}

/// Coordenadas con dos decimales como máximo, igual que TypeScript.
fn xy_key(x: f64, y: f64) -> String {
    format!("{},{}", round2(x), round2(y))
}

fn round2(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

pub fn cable_key(sheet: i64, cable: i64) -> String {
    format!("{sheet}:{cable}")
}
