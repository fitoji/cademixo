//! CLI del motor headless: una solicitud JSON por línea, una respuesta JSON por
//! línea, con el estado de la revisión cargada entre pedidos.
//!
//! Los diagnósticos van a stderr; stdout queda limpio para el adaptador.

// El prototipo modela el registro y el circuito completos del contrato: varios
// campos (designador, kind, presionable, colores) sólo los consume la UI o rutas
// que este corte no porta. Se conservan para no divergir del modelo original.
#![expect(dead_code, reason = "campos del contrato que este corte todavía no consume")]

mod circuit;
mod model;
mod netlist;
mod network;
mod pins;
mod spec;
mod wire;

use std::collections::HashSet;
use std::io::{self, BufRead, Write};

use serde_json::{json, Value};

use circuit::BuiltCircuit;
use model::Record;
use wire::{failure, invalid_request, validation_issues};

struct Loaded {
    revision: i64,
    built: BuiltCircuit,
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
                        self.loaded = Some(Loaded { revision, built: built.clone() });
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
                Some(_) => failure(
                    request,
                    "circuit_build_failed",
                    "la simulación del motor headless todavía no está implementada",
                    None,
                ),
            },
            _ => invalid_request(request, &["command.op"]),
        }
    }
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
