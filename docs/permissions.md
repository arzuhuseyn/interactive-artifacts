# Player permissions

The review controls [browser persistence](state.md). Native requests always start without grants. Browser requests for external resources and device access remain blocked. An artifact can ask the native Player to perform a single action. Review the full destination or text and deny anything unexpected. A URL may contain information the artifact wants to send. Once you share data, the artifact can use it in the current session and include it in later requests.

Move the pointer to the top edge during playback. Use the **Access** shield to unblock operations or clear the browser profile and the exact file’s native note. **Deny** rejects one request. **Block for session** rejects further requests of that kind until unblocked or playback ends. **Allow once** runs only the displayed operation. Camera and microphone may also need macOS approval. Closing the document cancels pending requests. Completed actions cannot be undone by closing.

Try [Access notebook](../fixtures/access.ia). It has separate controls for each operation. In your own packaged JS call the API directly from a click handler.

```js
document.querySelector('#restore').onclick = async () => {
  try {
    document.querySelector('textarea').value = await window.ia.request('storage.read')
  } catch {
    document.querySelector('output').textContent = 'Request declined or unavailable'
  }
}
```

| Operation | Optional second argument | Promise result |
|---|---|---|
| storage.write | Text | Empty string after replacing one saved note |
| storage.read | — | Saved text or an empty string |
| file.open | — | UTF-8 text from a selected local regular file |
| file.save | Text | Empty string after creating a new local .txt file |
| clipboard.read | — | Plain text |
| clipboard.write | Text | Empty string after replacing clipboard contents |
| network.get | Full HTTPS URL | UTF-8 response body |
| camera.photo | — | JPEG data URL, longest edge up to 320 pixels |
| microphone.clip | — | Two-second AAC audio clip as an MP4 data URL |

One request at a time, up to 12 requests per minute per playback. Arguments are limited to 8 KiB UTF-8. Text file, clipboard and HTTPS reads are limited to 32 KiB. Media transfers have a 44,000-byte encoded-file limit. Failures reject the promise. Handle returned strings as untrusted text. Saved text lives in local Player preferences under the package digest. Identical copies share this state, edits make a new version. Avoid secrets. Browser storage uses a separate partition controlled at review. Private playback denies both native note operations.

HTTPS supports a lowercase domain name with a public IPv4 address, default port and an ASCII URL of up to 1024 characters. The helper pins a checked address for the connection and uses the hostname for TLS. It sends a single HTTP/1.0 GET, without cookies, credentials, redirects or custom headers. Only status 200 and uncompressed UTF-8 text without transfer coding are supported. Some servers will be incompatible. The broker and local signing setup have not had an independent audit.

## Verification

Run `make test-access` for local URL and response checks, `make test-import` for signed Player integration, and `make test-chromium` for the isolated bridge. The tests simulate media results and leave camera and microphone untouched. The integration test uses a reserved invalid domain to exercise broker failure. The optional command `.build/access-test --online` sends one public GET to example.com.
