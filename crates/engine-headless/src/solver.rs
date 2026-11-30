//! Solver de continuidad, portado de `app/src/sim/solver.ts`.
//!
//! Estado de contactos → alcanzabilidad desde fase y neutro → cargas. Se
//! conservan las mismas reglas de temporizados, conmutadores y bobinas
//! biestables; lo que no usa el escenario de referencia queda igual de explícito
//! que en el original.

use std::collections::{HashMap, HashSet};

use crate::circuit::{SimDevice, SimDeviceKind};
use crate::spec::Timer;

const MAX_ITERATIONS: usize = 40;

fn is_conductive_contact(kind: SimDeviceKind) -> bool {
    matches!(
        kind,
        SimDeviceKind::ContactNo
            | SimDeviceKind::ContactNc
            | SimDeviceKind::ButtonNo
            | SimDeviceKind::ButtonNc
            | SimDeviceKind::Changeover
            | SimDeviceKind::Fuse
            | SimDeviceKind::Thermal
    )
}

fn is_load(kind: SimDeviceKind) -> bool {
    matches!(kind, SimDeviceKind::Coil | SimDeviceKind::Lamp | SimDeviceKind::Motor)
}

#[derive(Debug, Clone, Default)]
pub struct TimerState {
    pub on_ready: bool,
    pub off_ready: bool,
}

#[derive(Debug, Clone, Default)]
pub struct SimOptions {
    pub pressed: HashSet<String>,
    pub changeovers: HashMap<String, i64>,
    pub initial_energized: Vec<String>,
    pub max_iterations: Option<usize>,
    pub timers: HashMap<String, TimerState>,
    pub latched: Vec<String>,
    pub reset: HashSet<String>,
}

#[derive(Debug, Clone, Default)]
pub struct SimState {
    pub energized: HashSet<String>,
    pub closed: HashSet<String>,
    pub loads: HashSet<String>,
    pub live_nets: HashSet<i64>,
    pub iterations: usize,
    pub stable: bool,
    pub oscillating: Option<HashSet<String>>,
}

fn set_key(set: &HashSet<String>) -> Vec<String> {
    let mut keys: Vec<String> = set.iter().cloned().collect();
    keys.sort();
    keys
}

pub fn simulate(devices: &[SimDevice], supply: (i64, i64), options: &SimOptions) -> SimState {
    let (live, ret) = supply;
    let max_iterations = options.max_iterations.unwrap_or(MAX_ITERATIONS);

    let mut energized: HashSet<String> = options.initial_energized.iter().cloned().collect();
    let mut seen: HashSet<Vec<String>> = HashSet::new();
    seen.insert(set_key(&energized));

    for iteration in 1..=max_iterations {
        // 1. Estado de cada contacto.
        let mut closed: HashSet<String> = HashSet::new();
        for device in devices {
            match device.kind {
                SimDeviceKind::ButtonNo => {
                    if options.pressed.contains(&device.id) {
                        closed.insert(device.id.clone());
                    }
                }
                SimDeviceKind::ButtonNc => {
                    if !options.pressed.contains(&device.id) {
                        closed.insert(device.id.clone());
                    }
                }
                SimDeviceKind::ContactNo => {
                    if let Some(timer) = device.timer {
                        let state = options.timers.get(&device.part);
                        let on_ready = state.is_some_and(|t| t.on_ready);
                        let off_ready = state.is_some_and(|t| t.off_ready);
                        let coil_on = energized.contains(&device.part);
                        let closes = match timer {
                            Timer::On => coil_on && on_ready,
                            Timer::Off => coil_on || off_ready,
                            Timer::Both => {
                                if coil_on {
                                    on_ready
                                } else {
                                    off_ready
                                }
                            }
                        };
                        if closes {
                            closed.insert(device.id.clone());
                        }
                    } else if energized.contains(&device.part) {
                        closed.insert(device.id.clone());
                    }
                }
                SimDeviceKind::ContactNc => {
                    if let Some(timer) = device.timer {
                        let state = options.timers.get(&device.part);
                        let on_ready = state.is_some_and(|t| t.on_ready);
                        let off_ready = state.is_some_and(|t| t.off_ready);
                        let coil_on = energized.contains(&device.part);
                        let closes = match timer {
                            Timer::On => {
                                if coil_on {
                                    !on_ready
                                } else {
                                    true
                                }
                            }
                            Timer::Off => {
                                if coil_on {
                                    false
                                } else {
                                    !off_ready
                                }
                            }
                            Timer::Both => {
                                if coil_on {
                                    !on_ready
                                } else {
                                    !off_ready
                                }
                            }
                        };
                        if closes {
                            closed.insert(device.id.clone());
                        }
                    } else if !energized.contains(&device.part) {
                        closed.insert(device.id.clone());
                    }
                }
                SimDeviceKind::Fuse | SimDeviceKind::Thermal => {
                    closed.insert(device.id.clone());
                }
                SimDeviceKind::Changeover => {
                    if let Some(info) = &device.changeover {
                        let position = options.changeovers.get(&info.0).copied().unwrap_or(0);
                        if info.1 as i64 == position {
                            closed.insert(device.id.clone());
                        }
                    }
                }
                _ => {}
            }
        }

        // 2. Alcanzabilidad desde fase y desde neutro, sólo con contactos.
        let mut adjacent: HashMap<i64, Vec<i64>> = HashMap::new();
        let link = |a: i64, b: i64, adjacent: &mut HashMap<i64, Vec<i64>>| {
            adjacent.entry(a).or_default().push(b);
            adjacent.entry(b).or_default().push(a);
        };
        for device in devices {
            if !is_conductive_contact(device.kind) || !closed.contains(&device.id) {
                continue;
            }
            link(device.a, device.b, &mut adjacent);
        }
        let reach = |from: i64| -> HashSet<i64> {
            let mut seen_nets: HashSet<i64> = HashSet::new();
            seen_nets.insert(from);
            let mut stack = vec![from];
            while let Some(net) = stack.pop() {
                for next in adjacent.get(&net).map(Vec::as_slice).unwrap_or(&[]) {
                    if seen_nets.insert(*next) {
                        stack.push(*next);
                    }
                }
            }
            seen_nets
        };
        let live_nets = reach(live);
        let return_nets = reach(ret);

        // 3. Cargas.
        let mut motor_live: HashMap<String, HashSet<i64>> = HashMap::new();
        for device in devices {
            if device.kind != SimDeviceKind::Motor {
                continue;
            }
            let nets = motor_live.entry(device.part.clone()).or_default();
            if live_nets.contains(&device.a) {
                nets.insert(device.a);
            }
            if live_nets.contains(&device.b) {
                nets.insert(device.b);
            }
        }

        let mut loads: HashSet<String> = HashSet::new();
        let mut next_energized: HashSet<String> = HashSet::new();
        for device in devices {
            if !is_load(device.kind) {
                continue;
            }
            if device.kind == SimDeviceKind::Motor {
                let phases = motor_live.get(&device.part).map_or(0, HashSet::len);
                let straddles = (live_nets.contains(&device.a) && return_nets.contains(&device.b))
                    || (live_nets.contains(&device.b) && return_nets.contains(&device.a));
                if phases >= 2 || straddles {
                    loads.insert(device.id.clone());
                }
                continue;
            }
            let forward = live_nets.contains(&device.a) && return_nets.contains(&device.b);
            let backward = live_nets.contains(&device.b) && return_nets.contains(&device.a);
            if !forward && !backward {
                continue;
            }
            loads.insert(device.id.clone());
            if device.kind == SimDeviceKind::Coil {
                next_energized.insert(device.part.clone());
            }
        }

        // Bobinas biestables: mantienen su estado aunque no llegue tensión.
        for part in &options.latched {
            let is_latching = devices.iter().any(|d| &d.part == part && d.latching);
            if !is_latching || options.reset.contains(part) {
                continue;
            }
            next_energized.insert(part.clone());
        }

        if set_key(&next_energized) == set_key(&energized) {
            return SimState {
                energized: next_energized,
                closed,
                loads,
                live_nets,
                iterations: iteration,
                stable: true,
                oscillating: None,
            };
        }

        let next_key = set_key(&next_energized);
        if seen.contains(&next_key) {
            return SimState {
                oscillating: Some(next_energized.clone()),
                energized: next_energized,
                closed,
                loads,
                live_nets,
                iterations: iteration,
                stable: false,
            };
        }
        seen.insert(next_key);
        energized = next_energized;
    }

    SimState {
        energized,
        closed: HashSet::new(),
        loads: HashSet::new(),
        live_nets: HashSet::new(),
        iterations: max_iterations,
        stable: false,
        oscillating: None,
    }
}
