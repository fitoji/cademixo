//! Netlist: dispositivos, redes y pertenencia, portado de `app/src/sim/netlist.ts`.
//!
//! La numeración de redes sigue el orden del original: primero los nodos de la
//! red, después los tramos. Es lo que hace que `supply` y los bornes de cada
//! dispositivo coincidan con TypeScript.

use std::collections::HashMap;

use crate::model::{net_key, Point, Record};
use crate::network::Network;
use crate::pins::attach_points;
use crate::spec::{spec_of, ComponentSpec, SimKind, Timer};

#[derive(Debug, Clone)]
pub struct Device {
    pub record_id: i64,
    pub code: i64,
    pub designator: String,
    pub part: String,
    pub kind: SimKind,
    pub pin_names: Vec<String>,
    pub nets: Vec<i64>,
    /// Nodo del grafo de cables de cada borne, en el mismo orden que `nets`.
    pub pin_nodes: Vec<String>,
    pub poles: Vec<(usize, usize)>,
    pub timer: Option<Timer>,
    pub timer_nc: bool,
    pub latching: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Netlist {
    pub sizes: HashMap<i64, usize>,
    pub devices: Vec<Device>,
    pub members: HashMap<i64, Vec<i64>>,
    pub record_nets: HashMap<i64, Vec<i64>>,
}

struct UnionFind {
    parent: HashMap<String, String>,
}

impl UnionFind {
    fn new() -> Self {
        UnionFind { parent: HashMap::new() }
    }

    fn add(&mut self, key: &str) {
        self.parent.entry(key.to_string()).or_insert_with(|| key.to_string());
    }

    fn find(&mut self, key: &str) -> String {
        self.add(key);
        let mut root = key.to_string();
        while self.parent.get(&root).map(String::as_str) != Some(root.as_str()) {
            root = self.parent.get(&root).cloned().unwrap_or_else(|| root.clone());
        }
        let mut current = key.to_string();
        while self.parent.get(&current).map(String::as_str) != Some(root.as_str()) {
            let next = self.parent.get(&current).cloned().unwrap_or_else(|| current.clone());
            self.parent.insert(current.clone(), root.clone());
            current = next;
        }
        root
    }

    fn union(&mut self, a: &str, b: &str) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra != rb {
            self.parent.insert(ra, rb);
        }
    }
}

fn pair_pins(count: usize) -> Vec<(usize, usize)> {
    if count < 2 {
        return Vec::new();
    }
    let half = count / 2;
    (0..half).map(|i| (i, i + half)).collect()
}

fn throw_indices(pin_names: &[String]) -> Option<(usize, usize, usize)> {
    if pin_names.len() != 3 {
        return None;
    }
    for pin in ["11", "12", "14"] {
        if !pin_names.iter().any(|name| name == pin) {
            return None;
        }
    }
    let index = |pin: &str| pin_names.iter().position(|name| name == pin).unwrap_or(0);
    Some((index("11"), index("12"), index("14")))
}

pub fn is_two_throw(pin_names: &[String]) -> bool {
    throw_indices(pin_names).is_some()
}

pub fn poles_of(pin_names: &[String], count: usize) -> Vec<(usize, usize)> {
    match throw_indices(pin_names) {
        None => pair_pins(count),
        Some((common, nc, no)) => vec![(common, nc), (common, no)]
            .into_iter()
            .filter(|(a, b)| *a < count && *b < count)
            .collect(),
    }
}

#[derive(Default)]
struct NetNumbering {
    by_key: HashMap<String, i64>,
    root_to_net: HashMap<String, i64>,
    next: i64,
}

impl NetNumbering {
    fn net_of(&mut self, key: &str, uf: &mut UnionFind) -> i64 {
        if let Some(id) = self.by_key.get(key) {
            return *id;
        }
        let root = uf.find(key);
        let id = match self.root_to_net.get(&root) {
            Some(id) => *id,
            None => {
                let id = self.next;
                self.next += 1;
                self.root_to_net.insert(root, id);
                id
            }
        };
        self.by_key.insert(key.to_string(), id);
        id
    }
}

fn apparatus_key(rec: &Record) -> String {
    if rec.designator.is_empty() {
        format!("#id:{}", rec.id)
    } else {
        rec.designator.clone()
    }
}

pub fn build_netlist(records: &[Record], network: &Network) -> Netlist {
    let pins = attach_points(records);
    let mut uf = UnionFind::new();

    for key in &network.order {
        uf.add(key);
    }

    for seg_id in &network.seg_order {
        let seg = network.segments.get(seg_id).expect("el tramo existe");
        uf.union(&seg.a, &seg.b);
        for key in &network.order {
            let node = network.nodes.get(key).expect("el nodo existe");
            if node.through.contains(seg_id) {
                uf.union(key, &seg.a);
            }
        }
    }

    let mut numbering = NetNumbering::default();

    let mut sizes: HashMap<i64, usize> = HashMap::new();
    for key in &network.order {
        let id = numbering.net_of(key, &mut uf);
        *sizes.entry(id).or_insert(0) += 1;
    }
    for seg_id in &network.seg_order {
        let seg = network.segments.get(seg_id).expect("el tramo existe");
        let a = seg.a.clone();
        let b = seg.b.clone();
        numbering.net_of(&a, &mut uf);
        numbering.net_of(&b, &mut uf);
    }

    let mut devices = Vec::new();
    let mut members: HashMap<i64, Vec<i64>> = HashMap::new();
    let mut record_nets: HashMap<i64, Vec<i64>> = HashMap::new();

    for rec in records {
        if !rec.is_connection() {
            continue;
        }
        let Some(pts) = rec.wire_points() else { continue };
        let a = net_key(rec.sheet, pts.x1, pts.y1);
        let b = net_key(rec.sheet, pts.x2, pts.y2);
        let na = numbering.net_of(&a, &mut uf);
        let nb = numbering.net_of(&b, &mut uf);
        record_nets.insert(rec.id, vec![na, nb]);
    }

    for rec in records {
        if !rec.is_component() {
            continue;
        }
        let Some(points) = pins.get(&rec.id) else { continue };
        if points.is_empty() {
            continue;
        }
        let pin_nodes: Vec<String> = points
            .iter()
            .map(|p: &Point| net_key(rec.sheet, p.x, p.y))
            .collect();
        let nets: Vec<i64> = pin_nodes
            .iter()
            .map(|key| numbering.net_of(key, &mut uf))
            .collect();
        for net in &nets {
            let entry = members.entry(*net).or_default();
            if !entry.contains(&rec.id) {
                entry.push(rec.id);
            }
        }
        let spec: ComponentSpec = spec_of(rec.code);
        devices.push(Device {
            record_id: rec.id,
            code: rec.code,
            designator: rec.designator.clone(),
            part: apparatus_key(rec),
            kind: spec.kind,
            pin_names: rec.pins.clone(),
            poles: poles_of(&rec.pins, nets.len()),
            nets,
            pin_nodes,
            timer: spec.timer,
            timer_nc: spec.timer.is_some() && spec.rest_closed,
            latching: spec.latching,
        });
    }

    Netlist { sizes, devices, members, record_nets }
}
