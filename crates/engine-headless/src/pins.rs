//! Puntos de conexión por componente, portados de `app/src/editor/pins.ts`.
//!
//! Un extremo de cable que cae dentro o sobre la caja declarada de un
//! componente es un borne. Con orientación no identidad el original también
//! acepta la caja dibujada; el prototipo no la modela (ver `LIMITACIONES.md`).

use std::collections::HashMap;

use crate::model::{Point, Record};

const TOL: f64 = 0.01;

fn inside_box(b: &(i64, f64, f64, f64, f64), x: f64, y: f64) -> bool {
    let (_, bx, by, bw, bh) = *b;
    x >= bx - TOL && x <= bx + bw + TOL && y >= by - TOL && y <= by + bh + TOL
}

pub fn attach_points(records: &[Record]) -> HashMap<i64, Vec<Point>> {
    let mut boxes: Vec<(i64, f64, f64, f64, f64)> = Vec::new();
    let mut wires: Vec<(Point, Point)> = Vec::new();

    for rec in records {
        if rec.is_component() {
            // El original acepta la caja dibujada y la declarada: con
            // orientación no coinciden y un borne puede caer sólo en una.
            if let Some(drawn) = rec.drawn_box() {
                boxes.push((rec.id, drawn.x, drawn.y, drawn.w, drawn.h));
            }
            if let Some(declared) = rec.declared_rect() {
                boxes.push((rec.id, declared.x, declared.y, declared.w, declared.h));
            }
            continue;
        }
        if let Some(pts) = rec.wire_points() {
            wires.push((
                Point { x: pts.x1, y: pts.y1 },
                Point { x: pts.x2, y: pts.y2 },
            ));
        }
    }

    let mut out: HashMap<i64, Vec<Point>> = HashMap::new();
    for (a, b) in wires {
        for p in [a, b] {
            for candidate in boxes.iter().filter(|bx| inside_box(bx, p.x, p.y)) {
                let list = out.entry(candidate.0).or_default();
                let duplicated = list
                    .iter()
                    .any(|q| (q.x - p.x).abs() < TOL && (q.y - p.y).abs() < TOL);
                if !duplicated {
                    list.push(p);
                }
            }
        }
    }

    for list in out.values_mut() {
        list.sort_by(|p, q| {
            if p.y == q.y {
                p.x.partial_cmp(&q.x).unwrap_or(std::cmp::Ordering::Equal)
            } else {
                p.y.partial_cmp(&q.y).unwrap_or(std::cmp::Ordering::Equal)
            }
        });
    }

    out
}
