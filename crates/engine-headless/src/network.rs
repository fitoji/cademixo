//! Red de cables: nodos, tramos y bornes, portada de `app/src/editor/network.ts`.
//!
//! Se conserva el orden de inserción de nodos y tramos porque de él dependen
//! los ids de red del netlist (el original numera recorriendo los `Map`).

use std::collections::HashMap;

use crate::model::{cable_key, net_key, Point, Record, WirePoints};
use crate::pins::attach_points;

pub const JUNCTION_CODE: i64 = 4001;
const TOL: f64 = 0.01;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NodeKind {
    End,
    Corner,
    Tee,
    Pin,
    Junction,
}

impl NodeKind {
    pub fn as_str(self) -> &'static str {
        match self {
            NodeKind::End => "end",
            NodeKind::Corner => "corner",
            NodeKind::Tee => "tee",
            NodeKind::Pin => "pin",
            NodeKind::Junction => "junction",
        }
    }
}

#[derive(Debug, Clone)]
pub struct NetNode {
    pub key: String,
    pub sheet: i64,
    pub x: f64,
    pub y: f64,
    pub ends: Vec<i64>,
    pub through: Vec<i64>,
    pub junction: bool,
    pub pin: bool,
    pub connected: bool,
    pub kind: NodeKind,
}

#[derive(Debug, Clone)]
pub struct Segment {
    pub id: i64,
    pub sheet: i64,
    pub cable: i64,
    pub a: String,
    pub b: String,
    pub points: WirePoints,
}

#[derive(Debug, Clone)]
pub struct JunctionPoint {
    pub x: f64,
    pub y: f64,
    pub sheet: i64,
    pub record_id: i64,
}

#[derive(Debug, Clone, Default)]
pub struct Network {
    pub nodes: HashMap<String, NetNode>,
    /// Orden de inserción de las claves de `nodes`.
    pub order: Vec<String>,
    pub segments: HashMap<i64, Segment>,
    /// Orden de inserción de los ids de tramo.
    pub seg_order: Vec<i64>,
    pub cables: HashMap<String, Vec<i64>>,
    pub junction_points: Vec<JunctionPoint>,
    pub pins: HashMap<i64, Vec<Point>>,
}

fn on_segment_interior(seg: &Segment, x: f64, y: f64) -> bool {
    let WirePoints { x1, y1, x2, y2 } = seg.points;
    if ((x - x1).abs() < TOL && (y - y1).abs() < TOL) || ((x - x2).abs() < TOL && (y - y2).abs() < TOL) {
        return false;
    }
    if (x1 - x2).abs() < TOL {
        return (x - x1).abs() < TOL && y > y1.min(y2) + TOL && y < y1.max(y2) - TOL;
    }
    if (y1 - y2).abs() < TOL {
        return (y - y1).abs() < TOL && x > x1.min(x2) + TOL && x < x1.max(x2) - TOL;
    }
    false
}

impl Network {
    fn ensure(&mut self, sheet: i64, x: f64, y: f64) -> &mut NetNode {
        let key = net_key(sheet, x, y);
        if !self.nodes.contains_key(&key) {
            self.order.push(key.clone());
            self.nodes.insert(
                key.clone(),
                NetNode {
                    key: key.clone(),
                    sheet,
                    x,
                    y,
                    ends: Vec::new(),
                    through: Vec::new(),
                    junction: false,
                    pin: false,
                    connected: false,
                    kind: NodeKind::End,
                },
            );
        }
        self.nodes.get_mut(&key).expect("el nodo se acaba de insertar")
    }
}

pub fn build_network(records: &[Record]) -> Network {
    let mut network = Network::default();
    let pins = attach_points(records);

    let mut sheet_of: HashMap<i64, i64> = HashMap::new();
    for rec in records {
        sheet_of.insert(rec.id, rec.sheet);
    }

    for rec in records {
        if rec.is_component() {
            continue;
        }
        if rec.code == JUNCTION_CODE {
            if let (Some(x), Some(y)) = (
                rec.geometry.get(crate::model::GEOM_X).copied(),
                rec.geometry.get(crate::model::GEOM_Y).copied(),
            ) {
                if x.is_finite() && y.is_finite() {
                    network.junction_points.push(JunctionPoint {
                        x,
                        y,
                        sheet: rec.sheet,
                        record_id: rec.id,
                    });
                }
            }
            continue;
        }
        let Some(pts) = rec.wire_points() else { continue };
        let cable = rec.cable_number();
        network.segments.insert(
            rec.id,
            Segment {
                id: rec.id,
                sheet: rec.sheet,
                cable,
                a: net_key(rec.sheet, pts.x1, pts.y1),
                b: net_key(rec.sheet, pts.x2, pts.y2),
                points: pts,
            },
        );
        network.seg_order.push(rec.id);
        network
            .cables
            .entry(cable_key(rec.sheet, cable))
            .or_default()
            .push(rec.id);
    }

    // Extremos de cada tramo.
    let seg_ids = network.seg_order.clone();
    for id in seg_ids {
        let seg = network.segments.get(&id).cloned().expect("el tramo existe");
        network
            .ensure(seg.sheet, seg.points.x1, seg.points.y1)
            .ends
            .push(id);
        network
            .ensure(seg.sheet, seg.points.x2, seg.points.y2)
            .ends
            .push(id);
    }

    // Uniones declaradas.
    for rec in records {
        if rec.is_component() || rec.code != JUNCTION_CODE {
            continue;
        }
        if let (Some(x), Some(y)) = (
            rec.geometry.get(crate::model::GEOM_X).copied(),
            rec.geometry.get(crate::model::GEOM_Y).copied(),
        ) {
            if x.is_finite() && y.is_finite() {
                network.ensure(rec.sheet, x, y).junction = true;
            }
        }
    }

    // Bornes: marcan el nodo y se guardan por componente.
    for (component_id, points) in &pins {
        let sheet = sheet_of.get(component_id).copied().unwrap_or(0);
        for p in points {
            network.ensure(sheet, p.x, p.y).pin = true;
        }
    }
    network.pins = pins;

    // Proyección: un borne o una unión que cae en el medio de un tramo lo corta.
    let order = network.order.clone();
    let seg_ids = network.seg_order.clone();
    for key in &order {
        let node = network.nodes.get(key).cloned().expect("el nodo existe");
        let mut through = Vec::new();
        for seg_id in &seg_ids {
            let seg = network.segments.get(seg_id).expect("el tramo existe");
            if seg.sheet != node.sheet {
                continue;
            }
            if on_segment_interior(seg, node.x, node.y) {
                through.push(*seg_id);
            }
        }
        let node = network.nodes.get_mut(key).expect("el nodo existe");
        node.through = through;
    }

    for key in &order {
        let node = network.nodes.get_mut(key).expect("el nodo existe");
        let degree = node.ends.len() + node.through.len() * 2;
        node.connected = degree >= 2 || (!node.ends.is_empty() || !node.through.is_empty()) && node.pin;
        node.kind = if node.junction {
            NodeKind::Junction
        } else if node.pin {
            NodeKind::Pin
        } else if !node.through.is_empty() {
            NodeKind::Tee
        } else if node.ends.len() >= 2 {
            NodeKind::Corner
        } else {
            NodeKind::End
        };
    }

    network
}
