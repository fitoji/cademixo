//! Validación del contrato v1 y errores discriminados.
//!
//! Espeja `app/src/engine/types.ts` (`validateEngineRequest`) y los códigos de
//! error de `app/src/engine/runtime.ts`. Las solicitudes viajan como JSON crudo
//! y la respuesta las repite: el contrato exige que el adaptador reciba su
//! `requestId`, `projectRevision` y `command` tal como los envió.

use serde_json::{json, Value};

pub const PROTOCOL_VERSION: i64 = 1;

/// Problemas de forma de una solicitud, en el mismo orden que TypeScript.
pub fn validation_issues(request: &Value) -> Vec<&'static str> {
    let mut issues = Vec::new();

    let version = request.get("protocolVersion").and_then(Value::as_i64);
    if version != Some(PROTOCOL_VERSION) {
        issues.push("protocol_version");
    }

    let request_id = request.get("requestId").and_then(Value::as_str);
    if request_id.is_none_or(|id| id.trim().is_empty()) {
        issues.push("request_id");
    }

    let revision = request.get("projectRevision").and_then(Value::as_i64);
    if revision.is_none_or(|rev| rev < 0) {
        issues.push("project_revision");
    }

    let command = request.get("command");
    let op = command.and_then(|c| c.get("op")).and_then(Value::as_str);
    match op {
        Some("load") => {
            let records = command
                .and_then(|c| c.get("payload"))
                .and_then(|p| p.get("records"));
            if !records.is_some_and(Value::is_array) {
                issues.push("command.load.payload.records");
            }
        }
        Some("simulate") => {
            let inputs = command
                .and_then(|c| c.get("payload"))
                .and_then(|p| p.get("inputs"));
            match inputs {
                None => issues.push("command.simulate.payload.inputs"),
                Some(inputs) if !inputs.is_object() => issues.push("command.simulate.payload.inputs"),
                Some(inputs) => {
                    if !inputs.get("pressed").is_some_and(Value::is_array) {
                        issues.push("command.simulate.payload.inputs.pressed");
                    }
                    for key in ["protections", "changeovers", "timers"] {
                        if !inputs.get(key).is_some_and(Value::is_object) {
                            issues.push(match key {
                                "protections" => "command.simulate.payload.inputs.protections",
                                "changeovers" => "command.simulate.payload.inputs.changeovers",
                                _ => "command.simulate.payload.inputs.timers",
                            });
                        }
                    }
                    for (key, issue) in [
                        ("latched", "command.simulate.payload.inputs.latched"),
                        ("reset", "command.simulate.payload.inputs.reset"),
                        ("initialEnergized", "command.simulate.payload.inputs.initialEnergized"),
                    ] {
                        if !inputs.get(key).is_some_and(Value::is_array) {
                            issues.push(issue);
                        }
                    }
                }
            }
        }
        _ => issues.push("command.op"),
    }

    issues
}

/// Respuesta de error: repite la solicitud y agrega `ok: false` y `error`.
pub fn failure(request: &Value, code: &str, message: &str, details: Option<Value>) -> Value {
    let mut response = request.clone();
    if let Value::Object(map) = &mut response {
        map.insert("ok".to_string(), Value::Bool(false));
        let mut error = json!({ "code": code, "message": message });
        if let Some(details) = details {
            error["details"] = details;
        }
        map.insert("error".to_string(), error);
    }
    response
}

pub fn invalid_request(request: &Value, issues: &[&'static str]) -> Value {
    failure(
        request,
        "invalid_request",
        "solicitud inválida según el contrato",
        Some(json!({ "issues": issues })),
    )
}
