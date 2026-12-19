// X Video Downloader — service worker
// Receives download requests from the content script and saves the MP4 via chrome.downloads.

function sanitizeFilename(name) {
  let s = String(name || "x-video.mp4").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
  if (!s) s = "x-video.mp4";
  if (!/\.mp4$/i.test(s)) s += ".mp4";
  return s;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== "xvd-download") return;
  const filename = sanitizeFilename(msg.filename);
  try {
    chrome.downloads.download(
      {
        url: msg.url,
        filename: filename,
        conflictAction: "uniquify",
        saveAs: false
      },
      (id) => {
        const err = chrome.runtime.lastError;
        if (err) {
          sendResponse({ ok: false, error: String(err.message || err) });
        } else {
          sendResponse({ ok: true, id: id, filename: filename });
        }
      }
    );
  } catch (e) {
    sendResponse({ ok: false, error: String((e && e.message) || e) });
  }
  return true; // async response
});
