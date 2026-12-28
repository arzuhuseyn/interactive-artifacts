# Player permissions

See [web projects](web.md) for IA 0.4 per-origin approval, standard file inputs, capture and download controls. Before playback, select the native requests you want to review at the moment of use. Unchecked requests detected by the reader are blocked. You can unblock them using Access. The following limits apply to explicit native API requests.

The review controls [browser persistence](state.md). On Mac, **Choose all** includes the listed sites and native prompts. It leaves prompts for other sites off. Remembering selections applies only to the same file. Automatic playback is a separate choice. Hold Shift when opening to review saved choices. Windows website grants last one session. Device access on Mac still requires confirmation. For embedded video seeking, review the optional [YouTube verification and streaming grants](web.md). An artifact can ask the native Player to perform a single action. Review the full destination or text and deny anything unexpected. A URL may contain information the artifact wants to send. Once you share data, the artifact can use it in the current session and include it in later requests.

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

## External video

Add a static player iframe to a packaged HTML page. Replace the sample IDs with the IDs of videos you can embed. You can also use a button for a compact layout.

```html
<iframe title="Watch the lesson" src="https://www.youtube.com/embed/VIDEO_ID_11"></iframe>
<button type="button" data-ia-video="https://player.vimeo.com/video/123456789">Watch lesson</button>
```

In offline mode the macOS Player and Web Player replace these controls at page load with local buttons. An actual click requests permission. The Player shows the exact destination. **Allow once** opens a separate video panel on macOS or a dialog in the Web Player. The provider may require another click to start playback. **Block for session** stops all further video requests until you stop playback. On macOS you can also unblock them in Access.

**Always allow this video for this file** saves the exact URL against the file's SHA-256 digest. On subsequent opens, explicitly enable saved approvals to reuse them. Edits and different videos need their own approval. Choose **Forget video permissions** in the Mac Access menu or above the Web Player canvas to remove saved approvals for the file. Close an open video to stop that stream. Private playback on Mac ignores saved grants. Browser grants use the host site's local storage and survive Stop when available. They are separate from temporary artifact storage.

Accepted sources are HTTPS URLs on www.youtube.com or www.youtube-nocookie.com with /embed/ and an 11-character video ID, or player.vimeo.com with /video/ and a numeric ID of up to 12 digits. Omit query parameters and fragments. The Player uses youtube-nocookie.com or Vimeo's dnt=1 option. Providers can receive your IP, the video ID and browser or app information and can load resources from other services. An ID can itself identify you. Neither provider receives the artifact files through this feature.

The artifact cannot script the external player or read its data. The Mac panel uses a temporary WebKit store. Browser privacy settings, provider restrictions or offline use can prevent playback. Include a transcript or packaged video as a fallback. The Windows preview supports packaged video only. Use local WebM or MP4 files for offline playback.

## Verification

Run `make test-access` for local URL and response checks, `make test-import` for signed Player integration, and `make test-chromium` for the isolated bridge. The tests simulate media results and leave camera and microphone untouched. The integration test uses a reserved invalid domain to exercise broker failure. The optional command `.build/access-test --online` sends one public GET to example.com.
