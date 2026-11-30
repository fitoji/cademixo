//! CLI del motor headless: una solicitud JSON por línea, una respuesta JSON por
//! línea, con el estado de la revisión cargada entre pedidos.
//!
//! Los diagnósticos van a stderr; stdout queda limpio para el adaptador.

// El prototipo modela el registro y el circuito completos del contrato: varios
// campos (designador, kind, presionable, colores) sólo los consume la UI o rutas
// que este corte no porta. Se conservan para no divergir del modelo original.
#![expect(dead_code, reason = "campos del contrato que este corte todavía no consume")]

mod circuit;
mod direction;
mod faults;
mod flow;
mod model;
mod netlist;
mod network;
mod pins;
mod solver;
mod spec;
mod symbols;
mod wire;

use std::collections::HashSet;
use std::io::{self, BufRead, Write};

use serde_json::{json, Value};

use circuit::BuiltCircuit;
use model::Record;
use solver::{simulate, SimOptions, TimerState};
use wire::{failure, invalid_request, validation_issues};

struct Loaded {
    revision: i64,
    built: BuiltCircuit,
    records: Vec<Record>,
    network: network::Network,
}

#[derive(Default)]
struct Engine {
    loaded: Option<Loaded>,
}

fn records_of(request: &Value) -> Vec<Record> {
    request["command"]["payload"]["records"]
        .as_array()
        .map(|records| records.iter().filter_map(Record::from_json).collect())
        .unwrap_or_default()
}

fn open_records_of(request: &Value) -> HashSet<i64> {
    request["command"]["payload"]["openRecords"]
        .as_array()
        .map(|ids| ids.iter().filter_map(Value::as_i64).collect())
        .unwrap_or_default()
}

fn snapshot(built: &BuiltCircuit) -> Value {
    let devices: Vec<Value> = built
        .devices
        .iter()
        .map(|device| {
            let mut value = json!({
                "id": device.id,
                "kind": device.kind.as_str(),
                "a": device.a,
                "b": device.b,
                "part": device.part,
                "timerNC": device.timer_nc,
                "latching": device.latching,
            });
            if let Some(timer) = device.timer {
                value["timer"] = json!(match timer {
                    spec::Timer::On => "on",
                    spec::Timer::Off => "off",
                    spec::Timer::Both => "both",
                });
            }
            if let Some((group, throw)) = &device.changeover {
                value["changeover"] = json!({ "group": group, "throw": throw });
            }
            value
        })
        .collect();

    json!({ "devices": devices, "supply": [built.supply.0, built.supply.1] })
}

impl Engine {
    fn execute(&mut self, request: &Value) -> Value {
        let issues = validation_issues(request);
        if !issues.is_empty() {
            return invalid_request(request, &issues);
        }

        let revision = request["projectRevision"].as_i64().unwrap_or(0);
        let op = request["command"]["op"].as_str().unwrap_or("");

        match op {
            "load" => {
                let records = records_of(request);
                if records.is_empty() {
                    return failure(
                        request,
                        "circuit_build_failed",
                        "el circuito no armó",
                        None,
                    );
                }
                let network = network::build_network(&records);
                let open = open_records_of(request);
                match circuit::circuit_from(&records, &open, &network) {
                    Some(built) => {
                        self.loaded = Some(Loaded {
                            revision,
                            built: built.clone(),
                            records: records.clone(),
                            network: network.clone(),
                        });
                        let mut response = request.clone();
                        if let Value::Object(map) = &mut response {
                            map.insert("ok".to_string(), Value::Bool(true));
                            map.insert(
                                "result".to_string(),
                                json!({ "op": "load", "data": snapshot(&built) }),
                            );
                        }
                        response
                    }
                    None => failure(request, "circuit_build_failed", "el circuito no armó", None),
                }
            }
            "simulate" => match &self.loaded {
                None => failure(request, "engine_not_loaded", "no hay revisión cargada", None),
                Some(loaded) if revision < loaded.revision => failure(
                    request,
                    "stale_revision",
                    "la revisión del proyecto ya no coincide con la cargada",
                    Some(json!({
                        "currentRevision": loaded.revision,
                        "loadedRevision": loaded.revision,
                    })),
                ),
                Some(loaded) => {
                    let options = sim_options(request);
                    let state = simulate(&loaded.built.devices, loaded.built.supply, &options);
                    let fault = faults::detect_faults(&loaded.built.netlist, &loaded.network, &state);
                    let directions = direction::motor_directions(&loaded.built, &state);
                    let current = flow::current_flow(&loaded.records, &loaded.built, &state);

                    let mut response = request.clone();
                    if let Value::Object(map) = &mut response {
                        map.insert("ok".to_string(), Value::Bool(true));
                        map.insert(
                            "result".to_string(),
                            json!({ "op": "simulate", "data": simulation_result(&state, fault.as_ref(), &directions, &current) }),
                        );
                    }
                    response
                }
            },
            _ => invalid_request(request, &["command.op"]),
        }
    }
}

fn sim_options(request: &Value) -> SimOptions {
    let inputs = &request["command"]["payload"]["inputs"];
    let strings = |key: &str| -> Vec<String> {
        inputs[key]
            .as_array()
            .map(|items| items.iter().filter_map(Value::as_str).map(str::to_string).collect())
            .unwrap_or_default()
    };

    let mut pressed = std::collections::HashSet::new();
    pressed.extend(strings("pressed"));
    let mut reset = std::collections::HashSet::new();
    reset.extend(strings("reset"));

    let mut changeovers = std::collections::HashMap::new();
    if let Some(map) = inputs["changeovers"].as_object() {
        for (key, value) in map {
            if let Some(number) = value.as_i64() {
                changeovers.insert(key.clone(), number);
            }
        }
    }

    let mut timers = std::collections::HashMap::new();
    if let Some(map) = inputs["timers"].as_object() {
        for (key, value) in map {
            timers.insert(
                key.clone(),
                TimerState {
                    on_ready: value["onReady"].as_bool().unwrap_or(false),
                    off_ready: value["offReady"].as_bool().unwrap_or(false),
                },
            );
        }
    }

    SimOptions {
        pressed,
        changeovers,
        initial_energized: strings("initialEnergized"),
        max_iterations: inputs["maxIterations"].as_u64().map(|n| n as usize),
        timers,
        latched: strings("latched"),
        reset,
    }
}

fn sorted_strings(set: &std::collections::HashSet<String>) -> Vec<String> {
    let mut values: Vec<String> = set.iter().cloned().collect();
    values.sort();
    values
}

/// JSON de una coordenada: entero cuando no tiene decimales, como JavaScript.
fn coord(value: f64) -> Value {
    if value.fract() == 0.0 && value.abs() < 9_007_199_254_740_992.0 {
        json!(value as i64)
    } else {
        json!(value)
    }
}

fn sorted_numbers(values: &[i64]) -> Vec<i64> {
    let mut sorted = values.to_vec();
    sorted.sort_unstable();
    sorted
}

fn simulation_result(
    state: &solver::SimState,
    fault: Option<&faults::Fault>,
    directions: &[(i64, i64)],
    current: &flow::CurrentFlow,
) -> Value {
    let mut directions: Vec<(i64, i64)> = directions.to_vec();
    directions.sort_unstable();

    json!({
        "energized": sorted_strings(&state.energized),
        "closed": sorted_strings(&state.closed),
        "loads": sorted_strings(&state.loads),
        "iterations": state.iterations,
        "stable": state.stable,
        "oscillating": state.oscillating.as_ref().map(|set| json!({ "energized": sorted_strings(set) })),
        "fault": fault.map(|fault| json!({
            "kind": fault.kind.as_str(),
            "nets": [fault.nets.0, fault.nets.1],
            "recordIds": sorted_numbers(&fault.record_ids),
            "culprit": fault.culprit.as_ref().map(|culprit| json!({
                "recordId": culprit.record_id,
                "pins": [culprit.pins.0, culprit.pins.1],
            })),
            "tags": [fault.tags.0.code(), fault.tags.1.code()],
            "shortNode": fault.short_node.as_ref().map(|node| json!({
                "key": node.key,
                "sheet": node.sheet,
                "x": coord(node.x),
                "y": coord(node.y),
                "kind": node.kind.as_str(),
                "records": node.records,
            })),
        })),
        "motorDirections": directions
            .iter()
            .map(|(record_id, direction)| json!({ "recordId": record_id, "direction": direction }))
            .collect::<Vec<Value>>(),
        "flow": {
            "carrying": sorted_numbers(&current.carrying),
            "reversed": sorted_numbers(&current.reversed),
        },
    })
}

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = stdout.lock();
    let mut engine = Engine::default();

    for line in stdin.lock().lines() {
        let line = match line {
            Ok(line) => line,
            Err(error) => {
                eprintln!("error de lectura: {error}");
                break;
            }
        };
        if line.trim().is_empty() {
            continue;
        }

        let request: Value = match serde_json::from_str(&line) {
            Ok(value) => value,
            Err(error) => {
                eprintln!("solicitud ilegible: {error}");
                continue;
            }
        };

        let response = engine.execute(&request);
        if writeln!(out, "{response}").is_err() || out.flush().is_err() {
            break;
        }
    }
}
