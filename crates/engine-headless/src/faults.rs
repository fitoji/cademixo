//! Detección de fallos de fase, portada de `app/src/sim/faults.ts`.
//!
//! Se porta la detección completa de conflictos (cortos y derivaciones) y la
//! lista de registros afectados. `culprit` y `shortNode` no se portan: sólo se
//! calculan cuando YA hay un fallo, y el escenario de referencia no tiene
//! ninguno. Queda anotado en `LIMITACIONES.md`; no se rellenan con `null`
//! silenciosos.

use std::collections::{HashMap, HashSet};

use crate::netlist::Netlist;
use crate::solver::SimState;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PhaseTag {
    Unassigned,
    One,
    Two,
    Three,
    Neutral,
    Plus,
    Minus,
    Earth,
}

impl PhaseTag {
    fn as_str(self) -> &'static str {
        match self {
            PhaseTag::Unassigned => "0",
            PhaseTag::One => "1",
            PhaseTag::Two => "2",
            PhaseTag::Three => "3",
            PhaseTag::Neutral => "N",
            PhaseTag::Plus => "+",
            PhaseTag::Minus => "-",
            PhaseTag::Earth => "P",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PhaseConflict {
    Short,
    Earth,
}

impl PhaseConflict {
    pub fn as_str(self) -> &'static str {
        match self {
            PhaseConflict::Short => "short",
            PhaseConflict::Earth => "earth",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Fault {
    pub kind: PhaseConflict,
    pub nets: (i64, i64),
    pub record_ids: Vec<i64>,
    pub tags: (PhaseTag, PhaseTag),
}

/// Tabla de etiquetas por símbolo de alimentación, en orden de bornes.
fn supply_tags(code: i64) -> Option<&'static [PhaseTag]> {
    use PhaseTag::*;
    match code {
        3000 => Some(&[One]),
        3001 => Some(&[Neutral]),
        3002 => Some(&[Earth]),
        3003 => Some(&[One, Neutral]),
        3004 => Some(&[One, Two, Three]),
        3005 => Some(&[One, Two, Three, Earth]),
        3006 => Some(&[One, Two, Three, Neutral]),
        3007 => Some(&[One, Two, Three, Neutral, Earth]),
        3008 => Some(&[Plus]),
        3009 => Some(&[Minus]),
        3010 => Some(&[Plus, Minus]),
        3011 => Some(&[One, Neutral, Earth]),
        _ => None,
    }
}

/// Tabla de incompatibilidad: dos etiquetas distintas y asignadas chocan, salvo
/// que alguna sea tierra (derivación).
fn phase_conflict(a: PhaseTag, b: PhaseTag) -> Option<PhaseConflict> {
    if a == b || a == PhaseTag::Unassigned || b == PhaseTag::Unassigned {
        return None;
    }
    if a == PhaseTag::Earth || b == PhaseTag::Earth {
        return Some(PhaseConflict::Earth);
    }
    Some(PhaseConflict::Short)
}

struct UnionFind {
    parent: HashMap<i64, i64>,
}

impl UnionFind {
    fn new() -> Self {
        UnionFind { parent: HashMap::new() }
    }

    fn add(&mut self, net: i64) {
        self.parent.entry(net).or_insert(net);
    }

    fn find(&mut self, net: i64) -> i64 {
        let current = *self.parent.get(&net).unwrap_or(&net);
        if current == net {
            self.parent.insert(net, net);
            return net;
        }
        let root = self.find(current);
        self.parent.insert(net, root);
        root
    }

    fn union(&mut self, a: i64, b: i64) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra != rb {
            self.parent.insert(ra, rb);
        }
    }
}

pub fn detect_faults(netlist: &Netlist, state: &SimState) -> Option<Fault> {
    let mut uf = UnionFind::new();
    for net in netlist.sizes.keys() {
        uf.add(*net);
    }
    for nets in netlist.record_nets.values() {
        if nets.len() >= 2 {
            uf.union(nets[0], nets[1]);
        }
    }

    let by_record: HashMap<i64, &crate::netlist::Device> =
        netlist.devices.iter().map(|d| (d.record_id, d)).collect();
    for id in &state.closed {
        let Some(sep) = id.find(':') else { continue };
        let Ok(record_id) = id[..sep].parse::<i64>() else { continue };
        let Some((a, b)) = id[sep + 1..].split_once('-') else { continue };
        let (Ok(a), Ok(b)) = (a.parse::<usize>(), b.parse::<usize>()) else { continue };
        let Some(device) = by_record.get(&record_id) else { continue };
        let (Some(net_a), Some(net_b)) = (device.nets.get(a), device.nets.get(b)) else { continue };
        if *net_a < 0 || *net_b < 0 {
            continue;
        }
        uf.union(*net_a, *net_b);
    }

    let mut first_tag: HashMap<i64, PhaseTag> = HashMap::new();
    let mut first_net: HashMap<i64, i64> = HashMap::new();
    let mut conflicts: Vec<(PhaseConflict, i64, i64, PhaseTag, PhaseTag)> = Vec::new();

    for device in &netlist.devices {
        let Some(tags) = supply_tags(device.code) else { continue };
        let count = tags.len().min(device.nets.len());
        for pin in 0..count {
            let net = device.nets[pin];
            if net < 0 {
                continue;
            }
            let tag = tags[pin];
            let root = uf.find(net);
            match first_tag.get(&root) {
                None => {
                    first_tag.insert(root, tag);
                    first_net.insert(root, net);
                }
                Some(seen) => {
                    if let Some(kind) = phase_conflict(*seen, tag) {
                        conflicts.push((kind, *first_net.get(&root).unwrap_or(&net), net, *seen, tag));
                    }
                }
            }
        }
    }

    if conflicts.is_empty() {
        return None;
    }

    conflicts.sort_by(|x, y| {
        let kind_rank = |k: PhaseConflict| if k == PhaseConflict::Earth { 0 } else { 1 };
        kind_rank(x.0)
            .cmp(&kind_rank(y.0))
            .then(x.1.cmp(&y.1))
            .then(x.2.cmp(&y.2))
    });
    let (kind, a, b, ta, tb) = conflicts[0];

    let mut record_ids: HashSet<i64> = HashSet::new();
    for net in [a, b] {
        if let Some(members) = netlist.members.get(&net) {
            for id in members {
                record_ids.insert(*id);
            }
        }
    }
    let mut record_ids: Vec<i64> = record_ids.into_iter().collect();
    record_ids.sort_unstable();

    Some(Fault { kind, nets: (a, b), record_ids, tags: (ta, tb) })
}

impl PhaseTag {
    pub fn code(self) -> &'static str {
        self.as_str()
    }
}
