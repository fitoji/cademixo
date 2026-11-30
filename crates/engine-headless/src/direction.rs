//! Sentido de giro de los motores, portado de `app/src/sim/direction.ts`.
//!
//! Reconstruye la conectividad con los nets ORIGINALES del netlist y los polos
//! que el solver dejó cerrados: el remap del circuito había achatado L1/L2/L3.

use std::collections::{HashMap, HashSet};

use crate::circuit::BuiltCircuit;
use crate::solver::SimState;

fn is_phase_code(code: i64) -> bool {
    matches!(code, 3004..=3007)
}

struct UnionFind {
    parent: HashMap<i64, i64>,
}

impl UnionFind {
    fn new() -> Self {
        UnionFind { parent: HashMap::new() }
    }

    fn find(&mut self, x: i64) -> i64 {
        let current = *self.parent.get(&x).unwrap_or(&x);
        if current == x {
            self.parent.insert(x, x);
            return x;
        }
        let root = self.find(current);
        self.parent.insert(x, root);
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

/// `recordId -> +1 (horario) | -1 (antihorario)` para los motores del circuito.
pub fn motor_directions(built: &BuiltCircuit, state: &SimState) -> Vec<(i64, i64)> {
    let mut phase: Vec<i64> = Vec::new();
    for device in &built.netlist.devices {
        if !is_phase_code(device.code) {
            continue;
        }
        let mut nets: Vec<i64> = Vec::new();
        for net in &device.nets {
            if !nets.contains(net) {
                nets.push(*net);
            }
        }
        if phase.is_empty() && nets.len() >= 3 {
            phase = nets.into_iter().take(3).collect();
        }
    }

    let by_record: HashMap<i64, &crate::netlist::Device> =
        built.netlist.devices.iter().map(|d| (d.record_id, d)).collect();
    let mut uf = UnionFind::new();

    for id in &state.closed {
        let Some(sep) = id.find(':') else { continue };
        let Ok(record_id) = id[..sep].parse::<i64>() else { continue };
        let rest = &id[sep + 1..];
        let Some((a, b)) = rest.split_once('-') else { continue };
        let (Ok(a), Ok(b)) = (a.parse::<usize>(), b.parse::<usize>()) else { continue };
        let Some(device) = by_record.get(&record_id) else { continue };
        if !device.poles.iter().any(|(i, j)| *i == a && *j == b) {
            continue;
        }
        let (Some(net_a), Some(net_b)) = (device.nets.get(a), device.nets.get(b)) else { continue };
        if *net_a < 0 || *net_b < 0 {
            continue;
        }
        uf.union(*net_a, *net_b);
    }

    let mut result = Vec::new();
    for device in &built.netlist.devices {
        if device.code != 1000 {
            continue;
        }
        if phase.len() < 3 {
            result.push((device.record_id, 1));
            continue;
        }
        let index = |pin: &str| device.pin_names.iter().position(|name| name == pin);
        let (Some(u), Some(v), Some(w)) = (index("U1"), index("V1"), index("W1")) else {
            result.push((device.record_id, 1));
            continue;
        };
        let terminals = [device.nets.get(u), device.nets.get(v), device.nets.get(w)];
        if terminals.iter().any(|net| net.is_none_or(|net| *net < 0)) {
            result.push((device.record_id, 1));
            continue;
        }
        let order: Vec<i64> = terminals
            .iter()
            .map(|net| {
                let net = net.expect("ya se validó");
                phase
                    .iter()
                    .position(|p| uf.find(*p) == uf.find(*net))
                    .map(|position| position as i64)
                    .unwrap_or(-1)
            })
            .collect();
        let distinct: HashSet<i64> = order.iter().copied().collect();
        if order.iter().any(|p| *p < 0) || distinct.len() != 3 {
            result.push((device.record_id, 1));
            continue;
        }
        let mut inversions = 0;
        for i in 0..order.len() {
            for j in (i + 1)..order.len() {
                if order[i] > order[j] {
                    inversions += 1;
                }
            }
        }
        result.push((device.record_id, if inversions % 2 == 0 { 1 } else { -1 }));
    }

    result
}
