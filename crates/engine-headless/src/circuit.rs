//! Armado del circuito para el solver, portado de `app/src/sim/circuit.ts`.
//!
//! La alimentación sale de los símbolos del dibujo (3000/3001/3003…) y, si no
//! hay, del cable de fase/neutro más repetido. Una protección abierta no
//! conduce y se saca del circuito.

use std::collections::{HashMap, HashSet};

use crate::model::Record;
use crate::netlist::{build_netlist, is_two_throw, Device, Netlist};
use crate::network::Network;
use crate::spec::{spec_of, SimKind, Timer};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SimDeviceKind {
    Coil,
    Lamp,
    Motor,
    ContactNo,
    ContactNc,
    ButtonNo,
    ButtonNc,
    Fuse,
    Thermal,
    Changeover,
}

impl SimDeviceKind {
    pub fn as_str(self) -> &'static str {
        match self {
            SimDeviceKind::Coil => "coil",
            SimDeviceKind::Lamp => "lamp",
            SimDeviceKind::Motor => "motor",
            SimDeviceKind::ContactNo => "contactNO",
            SimDeviceKind::ContactNc => "contactNC",
            SimDeviceKind::ButtonNo => "buttonNO",
            SimDeviceKind::ButtonNc => "buttonNC",
            SimDeviceKind::Fuse => "fuse",
            SimDeviceKind::Thermal => "thermal",
            SimDeviceKind::Changeover => "changeover",
        }
    }
}

#[derive(Debug, Clone)]
pub struct SimDevice {
    pub id: String,
    pub kind: SimDeviceKind,
    pub a: i64,
    pub b: i64,
    pub part: String,
    pub timer: Option<Timer>,
    pub timer_nc: bool,
    pub latching: bool,
    pub changeover: Option<(String, usize)>,
}

#[derive(Debug, Clone)]
pub struct BuiltCircuit {
    pub devices: Vec<SimDevice>,
    pub supply: (i64, i64),
    pub netlist: Netlist,
}

fn sim_kind_of(device: &Device) -> Option<SimDeviceKind> {
    let spec = spec_of(device.code);
    match spec.kind {
        SimKind::Coil => Some(SimDeviceKind::Coil),
        SimKind::Lamp => Some(SimDeviceKind::Lamp),
        SimKind::Motor => Some(SimDeviceKind::Motor),
        SimKind::Fuse => Some(SimDeviceKind::Fuse),
        SimKind::Thermal => {
            if device.code == 6007 {
                Some(SimDeviceKind::Thermal)
            } else {
                Some(SimDeviceKind::ContactNc)
            }
        }
        SimKind::Contact => Some(if spec.rest_closed {
            SimDeviceKind::ContactNc
        } else {
            SimDeviceKind::ContactNo
        }),
        SimKind::Changeover => Some(SimDeviceKind::Changeover),
        SimKind::PushButton | SimKind::Selector => Some(if spec.rest_closed {
            SimDeviceKind::ButtonNc
        } else {
            SimDeviceKind::ButtonNo
        }),
        SimKind::Terminal | SimKind::Unknown => None,
    }
}

/// Kind de cada polo; un aparato de tres bornes reparte NC/NO.
fn sim_kinds_of(device: &Device) -> Vec<Option<SimDeviceKind>> {
    let kind = sim_kind_of(device);
    let Some(kind) = kind else {
        return device.poles.iter().map(|_| None).collect();
    };
    if !is_two_throw(&device.pin_names) || device.poles.len() != 2 {
        return device.poles.iter().map(|_| Some(kind)).collect();
    }
    match spec_of(device.code).kind {
        SimKind::PushButton | SimKind::Selector => {
            vec![Some(SimDeviceKind::ButtonNc), Some(SimDeviceKind::ButtonNo)]
        }
        SimKind::Contact => vec![Some(SimDeviceKind::ContactNc), Some(SimDeviceKind::ContactNo)],
        _ => device.poles.iter().map(|_| Some(kind)).collect(),
    }
}

pub fn circuit_from(records: &[Record], open_records: &HashSet<i64>, network: &Network) -> Option<BuiltCircuit> {
    let netlist = build_netlist(records, network);

    // El original recorre `Set` en orden de inserción: el primer net es el que
    // gana. Se guarda el orden además de la pertenencia.
    let mut live_group: HashSet<i64> = HashSet::new();
    let mut return_group: HashSet<i64> = HashSet::new();
    let mut live_order: Vec<i64> = Vec::new();
    let mut return_order: Vec<i64> = Vec::new();

    for device in &netlist.devices {
        let mut nets: Vec<i64> = Vec::new();
        for net in &device.nets {
            if !nets.contains(net) {
                nets.push(*net);
            }
        }
        match device.code {
            3000 => {
                if let Some(net) = nets.first() {
                    add(&mut live_group, &mut live_order, *net);
                }
            }
            3001 => {
                if let Some(net) = nets.first() {
                    add(&mut return_group, &mut return_order, *net);
                }
            }
            3003 => {
                if let Some(net) = nets.first() {
                    add(&mut live_group, &mut live_order, *net);
                }
                if let Some(net) = nets.get(1) {
                    add(&mut return_group, &mut return_order, *net);
                }
            }
            3004 => {
                for net in nets.iter().take(3) {
                    add(&mut live_group, &mut live_order, *net);
                }
            }
            3005 | 3006 => {
                for net in nets.iter().take(3) {
                    add(&mut live_group, &mut live_order, *net);
                }
                if let Some(net) = nets.get(3) {
                    add(&mut return_group, &mut return_order, *net);
                }
            }
            3007 => {
                for net in nets.iter().take(3) {
                    add(&mut live_group, &mut live_order, *net);
                }
                if let Some(net) = nets.get(3) {
                    add(&mut return_group, &mut return_order, *net);
                }
                if let Some(net) = nets.get(4) {
                    add(&mut return_group, &mut return_order, *net);
                }
            }
            _ => {}
        }
    }

    let live = live_order.first().copied().or_else(|| supply_net_of(records, &netlist, 4000))?;
    let ret = return_order.first().copied().or_else(|| supply_net_of(records, &netlist, 4010))?;
    if live == ret {
        return None;
    }

    let remap = |net: i64| {
        if return_group.contains(&net) {
            ret
        } else if live_group.contains(&net) {
            live
        } else {
            net
        }
    };

    let mut devices = Vec::new();
    for device in &netlist.devices {
        if open_records.contains(&device.record_id) {
            continue;
        }
        let kinds = sim_kinds_of(device);
        for (index, (a, b)) in device.poles.iter().enumerate() {
            let Some(kind) = kinds.get(index).copied().flatten() else { continue };
            let (Some(net_a), Some(net_b)) = (device.nets.get(*a), device.nets.get(*b)) else {
                continue;
            };
            devices.push(SimDevice {
                id: format!("{}:{a}-{b}", device.record_id),
                kind,
                a: remap(*net_a),
                b: remap(*net_b),
                part: device.part.clone(),
                timer: device.timer,
                timer_nc: device.timer_nc,
                latching: device.latching,
                changeover: if kind == SimDeviceKind::Changeover {
                    Some((device.record_id.to_string(), index))
                } else {
                    None
                },
            });
        }
    }

    Some(BuiltCircuit { devices, supply: (live, ret), netlist })
}

fn add(set: &mut HashSet<i64>, order: &mut Vec<i64>, net: i64) {
    if set.insert(net) {
        order.push(net);
    }
}

fn supply_net_of(records: &[Record], netlist: &Netlist, code: i64) -> Option<i64> {
    // Los empates los gana el primero que aparece, como el `Map` del original.
    let mut counts: HashMap<i64, usize> = HashMap::new();
    let mut order: Vec<i64> = Vec::new();
    for rec in records {
        if !rec.is_connection() || rec.code != code {
            continue;
        }
        if let Some(nets) = netlist.record_nets.get(&rec.id) {
            for net in nets {
                let entry = counts.entry(*net).or_insert(0);
                if *entry == 0 {
                    order.push(*net);
                }
                *entry += 1;
            }
        }
    }
    let mut best: Option<(i64, usize)> = None;
    for net in order {
        let count = counts.get(&net).copied().unwrap_or(0);
        if best.is_none_or(|(_, best_count)| count > best_count) {
            best = Some((net, count));
        }
    }
    best.map(|(net, _)| net)
}
