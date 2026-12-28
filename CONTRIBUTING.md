# Contributing to IA

Start with the [quick start](README.md) and [format contract](spec/format.md). Use a topic branch and describe the behavior change, affected profiles and tests in your pull request. Keep generated builds, local artifacts and credentials out of commits.

- Run `cargo fmt --check`, `cargo clippy --locked --all-targets --all-features -- -D warnings`, `cargo test --locked` and `make test`.
- For Player changes, use a logged-in Mac and run `make test-import test-worker test-chromium`. Try Open Folder with valid, invalid and unsupported files. Verify review, cancel, open and return to the folder.
- For MCP changes, run `make mcp-setup test-mcp`. For docs, use `make docs` and check the calculator and download at narrow and wide viewport widths.
- For the Chromium runtime, review any new package and its contents before changing pins. Follow [the lab checks](docs/chromium.md).

Add rejection tests for new inputs. Keep the written profile, schemas, Rust reader, native decoder and fixtures consistent. Follow the [design guide](docs/design.md). See [security reporting](SECURITY.md) for private issues.
