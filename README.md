# SnagX

**Snag videos from X in one click.**

![SnagX popup](screenshots/popup.png)

SnagX adds a download button to every video post on X (Twitter). Pick a quality, save the MP4 — free, open source, no login, no ads, no trackers.

## Features

- ⬇ **One-click download button** in the action bar of every video post (timeline and post pages)
- 🎚 **Pick your quality** — 720p, 480p or 320p MP4, or copy the direct video link
- ⚙️ **Default quality** in the popup (Ask / Best / 720p / 480p / 320p)
- 🕘 **Recent downloads** list + one click to open your Downloads folder
- 🧩 Works in the **Search browser** and any Chromium browser (Chrome, Edge, Brave, Arc)
- 🪶 Tiny: plain JavaScript, no dependencies, no build step

## Install

### Search browser (macOS)

Search → **Settings…** → **Extensions** → **Load an unpacked extension** → **Choose…** → select this folder. Restart Search once.

### Chrome / Chromium

`chrome://extensions` → enable **Developer mode** → **Load unpacked** → select this folder.

### Or let your agent install it

Paste this prompt into your coding agent (Claude Code, Codex, OpenCode, Cursor…):

```text
Install the SnagX browser extension from https://github.com/sarthakrawool/snagx for me.

1. Clone the repo to ~/Documents/Programming/snagx.
2. Load it as an unpacked extension:
   - Search browser (macOS): open Settings → Extensions → "Load an unpacked extension" → Choose… → select the cloned folder, click "Add Extension", then quit and reopen Search once so it picks up the new scripts.
   - Chrome / Edge / Brave / Arc: open chrome://extensions, enable Developer mode, click "Load unpacked" and select the cloned folder.
3. Verify it works: open a post with a video on x.com and confirm a ↓ button appears in the post's action bar, then tell me how to use it.
Keep the cloned folder where it is — the browser loads the extension from it. Don't change any code unless the install fails.
```

## Usage

1. Open x.com and find a post with a video.
2. Click the **↓** button in the post's action bar (next to Share).
3. Pick a quality — or set a default quality in the popup to skip the menu.
4. The MP4 lands in your Downloads folder as `handle_tweetId_quality.mp4`.

## How it works

| File | Role |
| --- | --- |
| `content.js` | Finds video posts, injects the download button, reads the tweet id, resolves the MP4 variants, shows the quality menu / toast |
| `background.js` | Service worker — saves the chosen file with `chrome.downloads.download` |
| `popup.html` / `popup.css` / `popup.js` | Popup UI — default quality, recent downloads, Downloads folder shortcut |
| `content.css` | Styles for the injected button, menu and toast |
| `icons/`, `icon.svg` | App icon |

Video variants are resolved through the public [fxtwitter](https://github.com/FxEmbed/FxEmbed) API (`api.fxtwitter.com/status/<id>`), read from x.com's own DOM (the timestamp link and the post's action bar), so no credentials or page hooks are needed.

## Privacy

No analytics, no accounts, no browsing data collected. The only network request the extension makes is to `api.fxtwitter.com` for the specific post you click.

## Good to know

- fxtwitter is a third-party public service — if it's ever unreachable the button shows "No video link found for this post".
- X changes its DOM from time to time; selectors live in `content.js` (`getTweetInfo`, `findActionBar`).
- Please only download content you have the right to save, and respect creators.

## License

[MIT](LICENSE) © Sarthak Rawool
