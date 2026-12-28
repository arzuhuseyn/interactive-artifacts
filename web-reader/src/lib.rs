//! Single-use worker ABI. All memory goes away with the worker after one read.
#![cfg(target_arch = "wasm32")]
use ia_core::{ARCHIVE_LIMIT, reader};
use serde_json::json;
use std::cell::RefCell;

thread_local! {
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(no_mangle)]
pub extern "C" fn allocate(len: usize) -> *mut u8 {
    if len == 0 || len > ARCHIVE_LIMIT {
        return std::ptr::null_mut();
    }
    INPUT.with_borrow_mut(|bytes| {
        bytes.resize(len, 0);
        bytes.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn inspect() -> *const u8 {
    let result = INPUT.with_borrow(|bytes| reader::web_assets(bytes.as_slice()));
    let response = match result {
        Err(err) => json!({"error":err.code()}),
        Ok((report, files)) => {
            let hints = ia_core::web::access_hints(&files);
            let inventory: Vec<_> = files
                .into_iter()
                .map(|(name, data)| {
                    let bytes = data.leak();
                    (name, bytes.as_ptr() as usize, bytes.len())
                })
                .collect();
            json!({"accessHints":hints,"manifest":report.manifest,"id":report.package_id,"publisher":report.publisher,
                "size":report.expanded_bytes,"inventory":inventory})
        }
    };
    let mut buffer = vec![0; 4];
    serde_json::to_writer(&mut buffer, &response).unwrap();
    let len = (buffer.len() - 4) as u32;
    buffer[..4].copy_from_slice(&len.to_le_bytes());
    buffer.leak().as_ptr()
}
