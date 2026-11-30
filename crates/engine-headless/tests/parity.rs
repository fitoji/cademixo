//! Paridad completa contra la referencia de TypeScript.
//!
//! Reproduce cada sesión de `app/test/engine-parity/pr1-reference.json` línea
//! por línea en un proceso del binario y exige igualdad de la respuesta JSON
//! completa: el adaptador recibe la solicitud repetida más `ok` y
//! `result`/`error`, así que cualquier campo de más o de menos es una diferencia.

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};

use serde_json::Value;

fn reference(file: &str) -> Value {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../app/test/engine-parity")
        .join(file);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("no se pudo leer {}: {error}", path.display()));
    serde_json::from_str(&text).expect("la referencia debe ser JSON válido")
}

struct Session {
    child: Child,
}

impl Session {
    fn start() -> Self {
        let child = Command::new(env!("CARGO_BIN_EXE_engine-headless"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("el binario debe arrancar");
        Session { child }
    }

    fn send(&mut self, request: &Value) -> Value {
        let stdin = self.child.stdin.as_mut().expect("stdin");
        writeln!(stdin, "{request}").expect("escribir la solicitud");
        stdin.flush().expect("flush");
        let stdout = self.child.stdout.as_mut().expect("stdout");
        let mut reader = BufReader::new(stdout);
        let mut line = String::new();
        reader.read_line(&mut line).expect("leer la respuesta");
        serde_json::from_str(line.trim()).expect("la respuesta debe ser JSON válido")
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn run_reference(reference: &Value, sessions: &[&str]) -> usize {
    let mut compared = 0;

    for session_name in sessions {
        let session_name = *session_name;
        let steps = reference["sessions"][session_name]
            .as_array()
            .unwrap_or_else(|| panic!("la sesión {session_name} debe existir"));
        let mut session = Session::start();

        for step in steps {
            let name = step["name"].as_str().unwrap_or("?");
            let expected = &step["response"];
            let actual = session.send(&step["request"]);

            assert_eq!(
                actual, *expected,
                "la respuesta completa del paso {session_name}/{name} debe coincidir"
            );
            compared += 1;
        }
    }

    compared
}

#[test]
fn las_respuestas_del_pr1_coinciden_con_typescript_paso_por_paso() {
    let reference = reference("pr1-reference.json");
    assert_eq!(run_reference(&reference, &["main", "withoutLoad"]), 7);
}

#[test]
fn la_referencia_de_fallo_incluye_culpable_y_nodo_del_corto() {
    let reference = reference("fault-reference.json");
    assert_eq!(run_reference(&reference, &["main"]), 2);

    let steps = reference["sessions"]["main"].as_array().expect("la sesión main existe");
    let fault = &steps[1]["response"]["result"]["data"]["fault"];
    assert_eq!(fault["kind"], "short", "el fixture produce un corto");
    assert!(fault["culprit"].is_object(), "el culpable no es nulo");
    assert!(fault["shortNode"].is_object(), "el nodo del corto no es nulo");
}

#[test]
fn la_referencia_rotada_coincide_con_typescript() {
    let reference = reference("rotated-reference.json");
    assert_eq!(run_reference(&reference, &["main"]), 2);
}
