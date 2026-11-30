//! Sentido de la corriente por cable, portado de `app/src/sim/flow.ts`.
//!
//! Grafo de puntos sobre la misma proyección de la red, aristas por tramos y
//! por aparatos que conducen, y BFS multi-fuente desde los bornes de fase.

use std::collections::HashMap;

use crate::circuit::BuiltCircuit;
use crate::model::{net_key, Record};
use crate::network::{build_network, Network};
use crate::solver::SimState;

/// Bornes del lado fase de cada símbolo de alimentación, en orden de archivo.
fn live_pin_count(code: i64) -> Option<usize> {
    match code {
        3000 => Some(usize::MAX),
        3001 => Some(0),
        3003 => Some(1),
        3004..=3006 => Some(3),
        3007 => Some(4),
        _ => None,
    }
}

#[derive(Debug, Clone, Default)]
pub struct CurrentFlow {
    pub carrying: Vec<i64>,
    pub reversed: Vec<i64>,
}

pub fn current_flow(records: &[Record], built: &BuiltCircuit, state: &SimState) -> CurrentFlow {
    let network: Network = build_network(records);
    let mut sheet_of: HashMap<i64, i64> = HashMap::new();
    for rec in records {
        sheet_of.insert(rec.id, rec.sheet);
    }

    let mut adjacent: HashMap<String, Vec<String>> = HashMap::new();
    let link = |a: &str, b: &str, adjacent: &mut HashMap<String, Vec<String>>| {
        if a == b {
            return;
        }
        adjacent.entry(a.to_string()).or_default().push(b.to_string());
        adjacent.entry(b.to_string()).or_default().push(a.to_string());
    };

    for seg in network.segments.values() {
        link(&seg.a, &seg.b, &mut adjacent);
    }
    for key in &network.order {
        let node = network.nodes.get(key).expect("el nodo existe");
        for seg_id in &node.through {
            if let Some(seg) = network.segments.get(seg_id) {
                link(&node.key, &seg.a, &mut adjacent);
                link(&node.key, &seg.b, &mut adjacent);
            }
        }
    }

    for device in &built.netlist.devices {
        let Some(points) = network.pins.get(&device.record_id) else { continue };
        let Some(sheet) = sheet_of.get(&device.record_id).copied() else { continue };
        for (i, j) in &device.poles {
            let id = format!("{}:{i}-{j}", device.record_id);
            if !state.closed.contains(&id) && !state.loads.contains(&id) {
                continue;
            }
            let (Some(a), Some(b)) = (points.get(*i), points.get(*j)) else { continue };
            link(
                &net_key(sheet, a.x, a.y),
                &net_key(sheet, b.x, b.y),
                &mut adjacent,
            );
        }
    }

    let mut seeds: Vec<String> = Vec::new();
    for device in &built.netlist.devices {
        let Some(live_count) = live_pin_count(device.code) else { continue };
        let Some(points) = network.pins.get(&device.record_id) else { continue };
        let Some(sheet) = sheet_of.get(&device.record_id).copied() else { continue };
        let count = live_count.min(points.len());
        let live: Vec<(&crate::model::Point, i64)> = points
            .iter()
            .take(count)
            .enumerate()
            .filter_map(|(index, point)| device.nets.get(index).map(|net| (point, *net)))
            .collect();
        if live.is_empty() {
            continue;
        }
        let same_net = live.iter().all(|(_, net)| *net == live[0].1);
        let inject = if live.len() > 1 && same_net { vec![live[0]] } else { live };
        for (point, _) in inject {
            seeds.push(net_key(sheet, point.x, point.y));
        }
    }
    if seeds.is_empty() {
        let live = built.supply.0;
        let mut vertex_net: HashMap<String, i64> = HashMap::new();
        for seg in network.segments.values() {
            let Some(nets) = built.netlist.record_nets.get(&seg.id) else { continue };
            vertex_net.entry(seg.a.clone()).or_insert(nets[0]);
            let b_net = nets.get(1).copied().unwrap_or(nets[0]);
            vertex_net.entry(seg.b.clone()).or_insert(b_net);
        }
        for (key, net) in vertex_net {
            if net == live {
                seeds.push(key);
            }
        }
    }

    let mut dist: HashMap<String, i64> = HashMap::new();
    let mut queue: Vec<String> = Vec::new();
    for key in seeds {
        if dist.contains_key(&key) {
            continue;
        }
        dist.insert(key.clone(), 0);
        queue.push(key);
    }
    let mut head = 0;
    while head < queue.len() {
        let key = queue[head].clone();
        head += 1;
        let d = *dist.get(&key).expect("la clave se encoló con distancia");
        if let Some(neighbours) = adjacent.get(&key) {
            for next in neighbours {
                if dist.contains_key(next) {
                    continue;
                }
                dist.insert(next.clone(), d + 1);
                queue.push(next.clone());
            }
        }
    }

    let mut carrying = Vec::new();
    let mut reversed = Vec::new();
    for id in &network.seg_order {
        let seg = network.segments.get(id).expect("el tramo existe");
        let da = dist.get(&seg.a);
        let db = dist.get(&seg.b);
        if da.is_none() && db.is_none() {
            continue;
        }
        carrying.push(*id);
        if let (Some(da), Some(db)) = (da, db) {
            if db < da {
                reversed.push(*id);
            }
        }
    }

    CurrentFlow { carrying, reversed }
}
