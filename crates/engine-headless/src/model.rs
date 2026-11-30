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

#[derive(Debug, Clone, Copy, PartialEq)]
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
    pub fn declared_rect(&self) -> Option<Rect> {
        let x = self.geom(GEOM_X)?;
        let y = self.geom(GEOM_Y)?;
        let width = self.geom(GEOM_WIDTH)?;
        let height = self.geom(GEOM_HEIGHT)?;
        if width <= 0.0 || height <= 0.0 {
            return None;
        }
        Some(Rect { x, y, w: width, h: height })
    }

    /// Orientación del registro: bitfield `giro | espejo` de `geometry[17]`.
    pub fn transform(&self) -> Transform {
        let slot = self.geom(GEOM_TRANSFORM).unwrap_or(0.0);
        if !slot.is_finite() {
            return Transform::IDENTITY;
        }
        let bits = (slot.trunc() as i64) & 7;
        Transform {
            rotation: ((bits & 3) * 90) as u16,
            mirror: bits & 4 != 0,
        }
    }

    /// Caja que ocupa el dibujo, ya transformada.
    ///
    /// Con orientación el original mide sobre el tamaño canónico del símbolo;
    /// si el código no declara tamaño, cae a la caja declarada, igual que acá.
    pub fn drawn_box(&self) -> Option<Rect> {
        let declared = self.declared_rect()?;
        let transform = self.transform();
        if transform.is_identity() {
            return Some(declared);
        }
        let base = match crate::symbols::symbol_size(self.code) {
            Some((w, h)) => Rect { x: declared.x, y: declared.y, w, h },
            None => declared,
        };
        Some(transform_box(&base, &transform))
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

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Transform {
    /// 0, 90, 180 o 270 grados horarios.
    pub rotation: u16,
    pub mirror: bool,
}

impl Transform {
    pub const IDENTITY: Transform = Transform { rotation: 0, mirror: false };

    pub fn is_identity(self) -> bool {
        self.rotation == 0 && !self.mirror
    }
}

#[derive(Debug, Clone, Copy)]
struct Matrix {
    a: f64,
    b: f64,
    c: f64,
    d: f64,
    e: f64,
    f: f64,
}

fn rotation_matrix(rotation: u16, pivot: Point) -> Matrix {
    let (x, y) = (pivot.x, pivot.y);
    match rotation {
        90 => Matrix { a: 0.0, b: 1.0, c: -1.0, d: 0.0, e: x + y, f: y - x },
        180 => Matrix { a: -1.0, b: 0.0, c: 0.0, d: -1.0, e: 2.0 * x, f: 2.0 * y },
        270 => Matrix { a: 0.0, b: -1.0, c: 1.0, d: 0.0, e: x - y, f: y + x },
        _ => Matrix { a: 1.0, b: 0.0, c: 0.0, d: 1.0, e: 0.0, f: 0.0 },
    }
}

fn mirror_matrix(pivot: Point) -> Matrix {
    Matrix { a: -1.0, b: 0.0, c: 0.0, d: 1.0, e: 2.0 * pivot.x, f: 0.0 }
}

/// `m ∘ n`: primero `n`, después `m`.
fn multiply(m: Matrix, n: Matrix) -> Matrix {
    Matrix {
        a: m.a * n.a + m.c * n.b,
        b: m.b * n.a + m.d * n.b,
        c: m.a * n.c + m.c * n.d,
        d: m.b * n.c + m.d * n.d,
        e: m.a * n.e + m.c * n.f + m.e,
        f: m.b * n.e + m.d * n.f + m.f,
    }
}

fn apply(matrix: Matrix, point: Point) -> Point {
    Point {
        x: matrix.a * point.x + matrix.c * point.y + matrix.e,
        y: matrix.b * point.x + matrix.d * point.y + matrix.f,
    }
}

fn transform_matrix(transform: Transform, pivot: Point) -> Matrix {
    let turn = rotation_matrix(transform.rotation, pivot);
    if transform.mirror {
        multiply(mirror_matrix(pivot), turn)
    } else {
        turn
    }
}

/// Envolvente mínima de la caja girada y espejada alrededor de su centro.
fn transform_box(base: &Rect, transform: &Transform) -> Rect {
    if transform.is_identity() {
        return *base;
    }
    let pivot = Point { x: base.x + base.w / 2.0, y: base.y + base.h / 2.0 };
    let matrix = transform_matrix(*transform, pivot);
    let corners = [
        Point { x: base.x, y: base.y },
        Point { x: base.x + base.w, y: base.y },
        Point { x: base.x, y: base.y + base.h },
        Point { x: base.x + base.w, y: base.y + base.h },
    ]
    .map(|corner| apply(matrix, corner));
    let min_x = corners.iter().map(|p| p.x).fold(f64::INFINITY, f64::min);
    let min_y = corners.iter().map(|p| p.y).fold(f64::INFINITY, f64::min);
    let max_x = corners.iter().map(|p| p.x).fold(f64::NEG_INFINITY, f64::max);
    let max_y = corners.iter().map(|p| p.y).fold(f64::NEG_INFINITY, f64::max);
    Rect { x: min_x, y: min_y, w: max_x - min_x, h: max_y - min_y }
}
