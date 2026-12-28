// One action per process. No module loader, native callbacks or persistent JS state.
use rquickjs::{Context, Runtime, context::intrinsic};
use serde::Deserialize;
use std::io::{self, Read, Write};
use std::process::ExitCode;
use std::time::{Duration, Instant};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Action {
    source: String,
    value: String,
    buttons: Vec<String>,
    click: usize,
}

fn plain(s: &str) -> bool {
    !s.trim().is_empty()
        && s.len() <= 128
        && s.bytes()
            .all(|b| (32..=126).contains(&b) && !matches!(b, b'<' | b'>'))
}

fn run(action: Action) -> Option<String> {
    if !plain(&action.value)
        || action.source.len() > 2048
        || action.source.contains('\0')
        || !(1..=4).contains(&action.buttons.len())
        || action.click >= action.buttons.len()
        || action
            .buttons
            .iter()
            .any(|id| id.is_empty() || id.len() > 16 || !id.bytes().all(|b| b.is_ascii_lowercase()))
    {
        return None;
    }
    let rt = Runtime::new().ok()?;
    rt.set_memory_limit(8 * 1024 * 1024);
    rt.set_max_stack_size(256 * 1024);
    let deadline = Instant::now() + Duration::from_millis(400);
    #[cfg(feature = "audit")]
    let mut signal = action.source == "while(true) {}";
    rt.set_interrupt_handler(Some(Box::new(move || {
        #[cfg(feature = "audit")]
        if signal {
            signal = false;
            let _ = io::stdout().write_all(b"started");
            let _ = io::stdout().flush();
        }
        Instant::now() >= deadline
    })));
    let context = Context::custom::<(intrinsic::Eval, intrinsic::Json)>(&rt).ok()?;
    context.with(|ctx| {
        let globals = ctx.globals();
        globals.set("__iaValue", action.value).ok()?;
        globals.set("__iaIDs", action.buttons).ok()?;
        globals.set("__iaIndex", action.click).ok()?;
        ctx.eval::<(), _>(
            r#"
            const [document, __iaClick] = (() => {
                const output = {value: __iaValue};
                const buttons = __iaIDs.map(id => ({id, onclick:null}));
                const clicked = buttons[__iaIndex];
                const doc = Object.freeze({querySelector(selector) {
                    if (selector === 'output') return output;
                    return buttons.find(b => '#' + b.id === selector) || null;
                }});
                return [doc, () => { clicked.onclick(); return String(output.value); }];
            })();
        "#,
        )
        .ok()?;
        ctx.eval::<(), _>(action.source).ok()?;
        let text = ctx.eval::<String, _>("__iaClick()").ok()?;
        plain(&text).then_some(text)
    })
}

fn main() -> ExitCode {
    // OS backstop if the player exits or the VM interrupt is delayed.
    #[cfg(unix)]
    unsafe {
        libc::alarm(3);
        let budget = libc::rlimit {
            rlim_cur: 2,
            rlim_max: 2,
        };
        if libc::setrlimit(libc::RLIMIT_CPU, &budget) != 0 {
            return ExitCode::FAILURE;
        }
    }
    let mut bytes = Vec::new();
    if std::env::args_os().len() != 1
        || io::stdin().take(6145).read_to_end(&mut bytes).is_err()
        || bytes.len() > 6144
    {
        return ExitCode::FAILURE;
    }
    #[cfg(feature = "audit")]
    if bytes.starts_with(b"audit:") {
        return audit::probe(&bytes);
    }
    match serde_json::from_slice(&bytes).ok().and_then(run) {
        Some(text) if io::stdout().write_all(text.as_bytes()).is_ok() => ExitCode::SUCCESS,
        _ => ExitCode::FAILURE,
    }
}

#[cfg(feature = "audit")]
mod audit;
