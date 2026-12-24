//! Diagnostic JSON-lines entrypoint. Never linked into the userscript.
use serde_json::json;
use std::io::{self, BufRead};

fn main() -> io::Result<()> {
    for line in io::stdin().lock().lines() {
        let result = serde_json::from_str(&line?)
            .map_err(|e| e.to_string())
            .and_then(mwi_engine::wasm::party_report);
        println!("{}", result.unwrap_or_else(|error| json!({"error":error})));
    }
    Ok(())
}
