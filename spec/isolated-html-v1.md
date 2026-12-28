# IA 0.1 · isolated-html-v1

This experimental profile implements a small event-driven HTML and JavaScript surface in IA Player. Use reviewed files only. It has no WebKit fallback. Reviewed offline-web files use the separate [Chromium runtime](../docs/chromium.md).

## Package

Use the [Score Keeper project](../fixtures/score/.ia.json) as a template. The format is 0.1, the profile is isolated-html-v1, and the entry is index.html. The only payloads are index.html and main.js, each at most 2,048 expanded bytes of UTF-8. Both network and storage must be false. No capabilities are accepted. The [container limits](format.md#container) also apply.

## Markup

Use exactly these lines, with one to four button lines. Tags and attributes are case-sensitive. Leading and trailing spaces and tabs are allowed on each line. LF and CRLF are accepted. No blank lines, additional attributes, CSS, nested markup, entities, links or other resources are supported.

```html
<!doctype html>
<main>
  <h1>Counter</h1>
  <output>0</output>
  <button id="add">Add one</button>
  <button id="reset">Reset</button>
</main>
<script src="main.js"></script>
```

Heading and button labels must be nonblank plain text without angle brackets, ampersands, control characters or invisible direction overrides. The heading has at most 64 Unicode scalars and button labels at most 32. Button labels and IDs must each be unique. Each ID uses 1–16 lowercase ASCII letters. The initial output is 1–128 printable ASCII characters excluding angle brackets and ampersands, with at least one non-space character.

## Action contract

The native player renders the heading, output and buttons. Only a button press in the approved document starts execution. Each press starts a new process and evaluates main.js, then invokes the selected button's onclick handler once. The previous output is supplied as a string. Changes to other variables disappear after the click.

```js
const count = document.querySelector("output");
document.querySelector("#add").onclick = () => {
  count.value = Number(count.value) + 1;
};
document.querySelector("#reset").onclick = () => {
  count.value = 0;
};
```

Only output and the declared button IDs are selectable. Reserve names starting with __ia for the player. Use synchronous code. The worker exposes no native objects or application callbacks. Date, timers, module loaders, browser APIs, host permissions and persistent storage are unavailable. The player accepts only nonblank, printable ASCII output up to 128 bytes without angle brackets. It displays the output literally.

Validation checks source size, encoding and control characters without evaluating code. A missing handler, syntax error, invalid output, worker failure or timeout leaves the last accepted output in place. Reload restores the original value. Export Original always copies the original archive.

## Limits

The disposable runtime uses QuickJS with an 8 MiB engine allocation limit, a 256 KiB engine stack limit and an interrupt check after 400 ms. The host sets a one-second deadline and cancels outstanding actions on view teardown. A two-second CPU limit and a three-second process alarm backstop the host. The request is bounded at 6,144 bytes and carries no archive path. See the [security boundaries](../SECURITY.md).
