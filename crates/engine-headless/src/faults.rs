//! Detección de fallos de fase, portada de `app/src/sim/faults.ts`.
//!
//! Incluye el culpable (el polo cerrado que completa el corto) y el nodo de
//! cableado donde se tocan las dos etiquetas. Ambos son `null` cuando el fallo
//! existe sin ellos, igual que en el original.

use std::collections::{HashMap, HashSet};

use crate::netlist::{Device, Netlist};
use crate::network::{NetNode, Network, NodeKind, Segment};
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
    pub fn code(self) -> &'static str {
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
pub struct Culprit {
    pub record_id: i64,
    pub pins: (usize, usize),
}

#[derive(Debug, Clone)]
pub struct FaultNode {
    pub key: String,
    pub sheet: i64,
    pub x: f64,
    pub y: f64,
    pub kind: NodeKind,
    pub records: Vec<i64>,
}

#[derive(Debug, Clone)]
pub struct Fault {
    pub kind: PhaseConflict,
    pub nets: (i64, i64),
    pub record_ids: Vec<i64>,
    pub culprit: Option<Culprit>,
    pub tags: (PhaseTag, PhaseTag),
    pub short_node: Option<FaultNode>,
}

struct ClosedPole {
    record_id: i64,
    pins: (usize, usize),
    net_a: i64,
    net_b: i64,
    key_a: Option<String>,
    key_b: Option<String>,
}

struct SupplyTag {
    net: i64,
    tag: PhaseTag,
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
        self.add(net);
        let mut root = net;
        while self.parent.get(&root).copied().unwrap_or(root) != root {
            root = self.parent.get(&root).copied().unwrap_or(root);
        }
        let mut current = net;
        while self.parent.get(&current).copied().unwrap_or(current) != root {
            let next = self.parent.get(&current).copied().unwrap_or(current);
            self.parent.insert(current, root);
            current = next;
        }
        root
    }

    fn union(&mut self, a: i64, b: i64) {
        let ra = self.find(a);
        let rb = self.find(b);
        if ra != rb {
            self.parent.insert(rb, ra);
        }
    }
}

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

fn phase_conflict(a: PhaseTag, b: PhaseTag) -> Option<PhaseConflict> {
    if a == b || a == PhaseTag::Unassigned || b == PhaseTag::Unassigned {
        return None;
    }
    if a == PhaseTag::Earth || b == PhaseTag::Earth {
        return Some(PhaseConflict::Earth);
    }
    Some(PhaseConflict::Short)
}

fn closed_pole_list(state: &SimState, netlist: &Netlist) -> Vec<ClosedPole> {
    let by_record: HashMap<i64, &Device> = netlist.devices.iter().map(|d| (d.record_id, d)).collect();
    let mut poles = Vec::new();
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
        poles.push(ClosedPole {
            record_id,
            pins: (a, b),
            net_a: *net_a,
            net_b: *net_b,
            key_a: device.pin_nodes.get(a).cloned(),
            key_b: device.pin_nodes.get(b).cloned(),
        });
    }
    poles
}

fn all_supply_tags(netlist: &Netlist) -> Vec<SupplyTag> {
    let mut out = Vec::new();
    for device in &netlist.devices {
        let Some(tags) = supply_tags(device.code) else { continue };
        for pin in 0..tags.len().min(device.nets.len()) {
            let net = device.nets[pin];
            if net < 0 {
                continue;
            }
            out.push(SupplyTag { net, tag: tags[pin] });
        }
    }
    out
}

fn reaches_kind(tags: &[SupplyTag], uf: &mut UnionFind, kind: PhaseConflict) -> bool {
    let mut seen: HashMap<i64, Vec<PhaseTag>> = HashMap::new();
    for SupplyTag { net, tag } in tags {
        let root = uf.find(*net);
        let list = seen.entry(root).or_default();
        for previous in list.iter() {
            if phase_conflict(*previous, *tag) == Some(kind) {
                return true;
            }
        }
        list.push(*tag);
    }
    false
}

fn find_culprit(netlist: &Netlist, state: &SimState, kind: PhaseConflict) -> Option<Culprit> {
    let tags = all_supply_tags(netlist);
    let mut uf = UnionFind::new();
    for net in netlist.sizes.keys() {
        uf.add(*net);
    }
    for nets in netlist.record_nets.values() {
        if nets.len() >= 2 {
            uf.union(nets[0], nets[1]);
        }
    }
    if reaches_kind(&tags, &mut uf, kind) {
        return None;
    }

    let mut poles = closed_pole_list(state, netlist);
    poles.sort_by(|x, y| {
        x.record_id
            .cmp(&y.record_id)
            .then(x.pins.0.cmp(&y.pins.0))
            .then(x.pins.1.cmp(&y.pins.1))
    });
    for pole in poles {
        uf.union(pole.net_a, pole.net_b);
        if reaches_kind(&tags, &mut uf, kind) {
            return Some(Culprit { record_id: pole.record_id, pins: pole.pins });
        }
    }
    None
}

fn supply_seeds(netlist: &Netlist) -> Vec<(String, PhaseTag)> {
    let mut out = Vec::new();
    for device in &netlist.devices {
        let Some(tags) = supply_tags(device.code) else { continue };
        for pin in 0..tags.len().min(device.pin_nodes.len()) {
            out.push((device.pin_nodes[pin].clone(), tags[pin]));
        }
    }
    out
}

fn conduction_adjacency(
    netlist: &Netlist,
    network: &Network,
    state: &SimState,
) -> HashMap<String, Vec<String>> {
    let mut adjacency: HashMap<String, Vec<String>> = HashMap::new();
    let add = |a: Option<&str>, b: Option<&str>, adjacency: &mut HashMap<String, Vec<String>>| {
        let (Some(a), Some(b)) = (a, b) else { return };
        if a == b {
            return;
        }
        adjacency.entry(a.to_string()).or_default().push(b.to_string());
        adjacency.entry(b.to_string()).or_default().push(a.to_string());
    };
    for id in &network.seg_order {
        let segment = network.segments.get(id).expect("el tramo existe");
        add(Some(&segment.a), Some(&segment.b), &mut adjacency);
    }
    for key in &network.order {
        let node = network.nodes.get(key).expect("el nodo existe");
        for segment_id in &node.through {
            if let Some(segment) = network.segments.get(segment_id) {
                add(Some(&node.key), Some(&segment.a), &mut adjacency);
            }
        }
    }
    for pole in closed_pole_list(state, netlist) {
        add(pole.key_a.as_deref(), pole.key_b.as_deref(), &mut adjacency);
    }
    adjacency
}

fn reachable(
    adjacency: &HashMap<String, Vec<String>>,
    sources: &[String],
    skip: Option<(&str, &str)>,
) -> HashSet<String> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut queue: Vec<String> = Vec::new();
    for source in sources {
        if seen.insert(source.clone()) {
            queue.push(source.clone());
        }
    }
    let mut head = 0;
    while head < queue.len() {
        let node = queue[head].clone();
        head += 1;
        if let Some(neighbours) = adjacency.get(&node) {
            for next in neighbours {
                if let Some((a, b)) = skip {
                    if (node == a && next == b) || (node == b && next == a) {
                        continue;
                    }
                }
                if seen.insert(next.clone()) {
                    queue.push(next.clone());
                }
            }
        }
    }
    seen
}

fn locate_cable_short(
    netlist: &Netlist,
    network: &Network,
    state: &SimState,
    tags: (PhaseTag, PhaseTag),
) -> Option<FaultNode> {
    let seeds = supply_seeds(netlist);
    let sources_a: Vec<String> = seeds
        .iter()
        .filter(|(_, tag)| *tag == tags.0)
        .map(|(key, _)| key.clone())
        .collect();
    let sources_b: Vec<String> = seeds
        .iter()
        .filter(|(_, tag)| *tag == tags.1)
        .map(|(key, _)| key.clone())
        .collect();
    if sources_a.is_empty() || sources_b.is_empty() {
        return None;
    }
    let adjacency = conduction_adjacency(netlist, network, state);

    struct Candidate<'a> {
        node: &'a NetNode,
        records: Vec<i64>,
        score: i32,
        segment: i64,
    }

    let mut candidates: Vec<Candidate> = Vec::new();
    for id in &network.seg_order {
        let segment: &Segment = network.segments.get(id).expect("el tramo existe");
        if segment.a == segment.b {
            continue;
        }
        let reach_a = reachable(&adjacency, &sources_a, Some((&segment.a, &segment.b)));
        let reach_b = reachable(&adjacency, &sources_b, Some((&segment.a, &segment.b)));
        if reach_a.iter().any(|key| reach_b.contains(key)) {
            continue;
        }

        let a_on_a = reach_a.contains(&segment.a);
        let b_on_a = reach_a.contains(&segment.b);
        let side: Vec<&String> = if a_on_a && !b_on_a {
            vec![&segment.b]
        } else if b_on_a && !a_on_a {
            vec![&segment.a]
        } else {
            vec![&segment.a, &segment.b]
        };
        for key in side {
            let Some(node) = network.nodes.get(key) else { continue };
            if node.through.is_empty() && !node.junction {
                continue;
            }
            let mut records: Vec<i64> = vec![segment.id];
            records.extend(node.through.iter().copied());
            records.extend(node.ends.iter().copied());
            records.sort_unstable();
            records.dedup();
            candidates.push(Candidate {
                node,
                records,
                score: if node.junction { 2 } else { 1 },
                segment: segment.id,
            });
        }
    }
    if candidates.is_empty() {
        return None;
    }
    candidates.sort_by(|x, y| {
        y.segment
            .cmp(&x.segment)
            .then(y.score.cmp(&x.score))
            .then(x.node.key.cmp(&y.node.key))
    });
    let best = &candidates[0];
    Some(FaultNode {
        key: best.node.key.clone(),
        sheet: best.node.sheet,
        x: best.node.x,
        y: best.node.y,
        kind: best.node.kind,
        records: best.records.clone(),
    })
}

pub fn detect_faults(netlist: &Netlist, network: &Network, state: &SimState) -> Option<Fault> {
    let mut uf = UnionFind::new();
    for net in netlist.sizes.keys() {
        uf.add(*net);
    }
    for nets in netlist.record_nets.values() {
        if nets.len() >= 2 {
            uf.union(nets[0], nets[1]);
        }
    }
    for pole in closed_pole_list(state, netlist) {
        uf.union(pole.net_a, pole.net_b);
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

    let tags = (ta, tb);
    Some(Fault {
        kind,
        nets: (a, b),
        record_ids,
        culprit: find_culprit(netlist, state, kind),
        tags,
        short_node: locate_cable_short(netlist, network, state, tags),
    })
}

