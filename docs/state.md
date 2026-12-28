# Saving state in IA Player

Paint a few tiles in [Patchwork](../examples/patchwork.ia), close the file and reopen it. Leave **Remember data on this Mac** on at review. Patchwork restores your drawing with browser storage. The undo list lives in JavaScript memory and starts empty.

The 0.4 web profile uses its own storage namespace. On macOS the offline and connected launchers also have separate sandbox containers. Clear data in the playback mode where you saved it. Origin approvals are tied to the exact archive, even across signed updates.

## Web APIs

Use the same code as on a website. No SDK, permission bridge or build plugin is required.

```js
const input = document.querySelector('textarea')
try {
  input.value = localStorage.getItem('draft') ?? ''
} catch {
  // Storage may be unavailable. Keep editing possible.
}
input.addEventListener('input', () => {
  try {
    localStorage.setItem('draft', input.value)
  } catch {
    document.querySelector('output').textContent = 'Could not save your draft'
  }
})
```

Use IndexedDB for larger structured records. Commit writes as the user edits and handle errors. Chromium applies its own Web Storage limit and Player configures a 64 MiB origin quota for quota-managed storage such as IndexedDB. This quota does not bound the combined size of every Chromium profile, log and cache on disk. Data can be lost on an interrupted write or storage eviction. Keep an export for important work.

LocalStorage and IndexedDB persist between approved launches. SessionStorage survives a reload in the same window and starts fresh on reopening. JavaScript variables, DOM edits, playback position and navigation history are not automatically serialized. The original archive and publisher signature stay intact. Sharing an .ia file does not send local state.

## Controls

On macOS, turn off **Remember data on this Mac** before Play for a fresh in-memory session. The choice applies to this opening, including Stop and Restart. Close the artifact to discard that session. Private playback cannot access the saved native note through storage.read or storage.write. Other explicitly approved actions, such as saving a separate file, still take effect. Preview generation and Finder never read the Player's saved browser data.

To start over, open with remembering enabled, then choose **Access → Clear saved data → Clear and Restart**. This resets the shared browser partition and the separate native note for this exact archive. Older native notes attached to different archive hashes remain separate. The running page is replaced, so keep a copy of important work first. Zoom preferences remain separate from content.

On Windows, choose **Play**, **Play privately** or **Clear data** in the review dialog. Windows has no native storage bridge.

## Storage identity

By default, the full archive SHA-256 selects the origin and partition. Moving, renaming or duplicating the file on the same account preserves access. Changing an unsigned file, including its preview, starts a new store. A title, path or project name alone cannot request another archive’s data.

To share storage across signed versions, list a root file called `ia-project.json` in the project inventory and sign each release using the same publisher key. Use a unique ID for each independent project.

```json
{"id":"studio.patchwork"}
```

All versions signed by that key with that ID can read and modify the same data, including older versions. Plan migrations accordingly. The project ID is visible during review. Unsigned projects and missing or invalid IDs use the archive hash instead. Never store secrets in browser storage.

## Checks

Run `make test-storage` after Chromium setup to test a write and read in separate lab processes. Run `make test-import` to exercise signed revisions, publisher isolation, private sessions, reset and helper restart inside the sandboxed macOS Player.
