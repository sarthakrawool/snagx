// X Video Downloader — content script
// Adds a download button to every tweet that has a video. Clicking it resolves the tweet's
// MP4 variants (via the public fxtwitter API) and saves the chosen quality through the
// service worker (chrome.downloads).
(() => {
  "use strict";
  if (window.__xvdContentLoaded) return;
  window.__xvdContentLoaded = true;

  let menuEl = null;
  let toastTimer = 0;
  const variantCache = new Map(); // tweetId -> Promise<variants[]>

  // ---------- tweet helpers ----------
  // X's own timestamp link looks like <a href="/user/status/<id>"><time>…</time></a>.
  // It is the most stable way to get the tweet's id and author without relying on
  // data-testid attributes (which X strips from time to time).
  function getTweetInfo(article) {
    if (!article) return null;
    const anchors = article.querySelectorAll('a[href*="/status/"]');
    let fallback = null;
    for (const a of anchors) {
      const href = a.getAttribute("href") || "";
      const m = href.match(/^\/([^/]+)\/status\/(\d+)/);
      if (!m) continue;
      const info = { handle: (m[1] || "x").replace(/[^A-Za-z0-9_]/g, "") || "x", id: m[2] };
      if (a.querySelector("time")) return info;
      if (!fallback) fallback = info;
    }
    return fallback;
  }

  function variantDims(v) {
    const m = String(v.url || "").match(/\/(\d{2,5})x(\d{2,5})\//);
    return m ? { w: +m[1], h: +m[2], dims: +m[1] + "\u00d7" + +m[2] } : null;
  }

  function variantLabel(v) {
    const d = variantDims(v);
    if (d) return Math.min(d.w, d.h) + "p";
    if (v.bitrate) return Math.round(v.bitrate / 1000) + " kbps";
    return "MP4";
  }

  // ---------- resolve variants ----------
  function fetchVariants(id) {
    if (variantCache.has(id)) return variantCache.get(id);
    const p = (async () => {
      try {
        const resp = await fetch("https://api.fxtwitter.com/status/" + encodeURIComponent(id), { credentials: "omit" });
        if (!resp.ok) return [];
        const j = await resp.json();
        const media = j && j.tweet && j.tweet.media;
        if (!media) return [];
        const vids = Array.isArray(media.videos) && media.videos.length ? media.videos : Array.isArray(media.all) ? media.all : [];
        const out = [];
        const seen = new Set();
        for (const v of vids) {
          for (const variant of v.variants || []) {
            if (!variant || typeof variant.url !== "string") continue;
            const ct = String(variant.content_type || "");
            if (ct !== "video/mp4" && !/\.mp4(\?|$)/.test(variant.url)) continue;
            if (seen.has(variant.url)) continue;
            seen.add(variant.url);
            out.push({ url: variant.url, bitrate: Number(variant.bitrate) || 0 });
          }
        }
        out.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        return out;
      } catch (e) {
        return [];
      }
    })();
    variantCache.set(id, p);
    // do not cache failures / empty results for the whole page life
    p.then((v) => {
      if (!v || !v.length) variantCache.delete(id);
    });
    return p;
  }

  const ICON =
    '<svg viewBox="0 0 24 24" width="18.75" height="18.75" fill="currentColor" aria-hidden="true"><path d="M12 3.5a1 1 0 0 1 1 1v9.2l3.1-3.1a1 1 0 1 1 1.4 1.4l-4.8 4.8a1 1 0 0 1-1.4 0L6.5 12a1 1 0 1 1 1.4-1.4L11 13.7V4.5a1 1 0 0 1 1-1Zm-6.5 13a1 1 0 0 1 1 1v1.5h11V17.5a1 1 0 1 1 2 0V19a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-1.5a1 1 0 0 1 1-1Z"/></svg>';

  // ---------- quality preference (set in the popup) ----------
  function readQualityPref() {
    return new Promise((resolve) => {
      let done = false;
      const fin = (v) => {
        if (done) return;
        done = true;
        resolve(v || "ask");
      };
      setTimeout(() => fin("ask"), 600);
      try {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
          const ret = chrome.storage.local.get(["snagx_quality"], (res) => {
            let err = null;
            try {
              err = chrome.runtime && chrome.runtime.lastError;
            } catch (e) {}
            fin(err ? "ask" : res && res.snagx_quality);
          });
          if (ret && typeof ret.then === "function") ret.then((res) => fin(res && res.snagx_quality), () => fin("ask"));
          return;
        }
      } catch (e) {}
      fin("ask");
    });
  }

  function pickByPref(variants, pref) {
    if (!pref || pref === "ask") return null;
    if (pref === "best") return variants[0] || null;
    for (const v of variants) {
      if (variantLabel(v) === pref) return v;
    }
    return variants[0] || null; // fallback: best available
  }

  // ---------- button injection ----------
  function findActionBar(article) {
    const groups = article.querySelectorAll('[role="group"]');
    let best = null;
    for (const g of groups) {
      const btns = g.querySelectorAll('button, [role="button"]');
      if (btns.length < 2) continue;
      for (const b of btns) {
        const al = (b.getAttribute("aria-label") || "").toLowerCase();
        if (al === "reply" || /\breply\b/.test(al) || /\breplies\b/.test(al)) return g;
      }
      if (!best && btns.length >= 3) best = g;
    }
    return best;
  }

  function addButtons() {
    let articles;
    try {
      articles = document.querySelectorAll("article");
    } catch (e) {
      return;
    }
    for (const article of articles) {
      if (!article.querySelector("video")) continue;
      const group = findActionBar(article);
      if (!group) continue;
      if (group.querySelector(".xvd-action-wrap")) continue;
      const wrap = document.createElement("div");
      wrap.className = "xvd-action-wrap";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "xvd-action-btn";
      btn.setAttribute("aria-label", "Download video");
      btn.setAttribute("title", "Download video");
      btn.innerHTML = ICON;
      wrap.appendChild(btn);
      group.appendChild(wrap);
    }
  }

  // ---------- toast ----------
  function toast(text, ms) {
    let t = document.querySelector(".xvd-toast");
    if (!t) {
      t = document.createElement("div");
      t.className = "xvd-toast";
      document.body.appendChild(t);
    }
    t.textContent = text;
    t.classList.add("xvd-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.classList.remove("xvd-show");
    }, ms || 2600);
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
        return;
      }
    } catch (e) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    } catch (e) {}
  }

  // ---------- download ----------
  function sendDownload(url, filename) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: "xvd-download", url: url, filename: filename }, (resp) => {
          const err = chrome.runtime.lastError;
          if (err) resolve({ ok: false, error: String(err.message || err) });
          else if (!resp) resolve({ ok: false, error: "No response from background" });
          else resolve(resp);
        });
      } catch (e) {
        resolve({ ok: false, error: String((e && e.message) || e) });
      }
    });
  }

  async function download(btn, handle, id, variant) {
    const label = variantLabel(variant);
    const filename = handle + "_" + id + "_" + label + ".mp4";
    btn.classList.add("xvd-busy");
    try {
      const resp = await sendDownload(variant.url, filename);
      if (resp && resp.ok) {
        toast("Downloading " + label + " MP4\u2026");
      } else {
        toast("Download failed: " + ((resp && resp.error) || "unknown error"));
      }
    } finally {
      btn.classList.remove("xvd-busy");
    }
  }

  // ---------- menu ----------
  function closeMenu() {
    if (menuEl && menuEl.parentNode) menuEl.parentNode.removeChild(menuEl);
    menuEl = null;
  }

  function showMenu(btn, variants, handle, id) {
    closeMenu();
    const menu = document.createElement("div");
    menu.className = "xvd-menu";
    menu.setAttribute("role", "menu");

    const title = document.createElement("div");
    title.className = "xvd-menu-title";
    title.textContent = "Download video";
    menu.appendChild(title);

    for (const v of variants) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "xvd-menu-item";
      b.setAttribute("role", "menuitem");
      const q = document.createElement("span");
      q.className = "xvd-q";
      q.textContent = variantLabel(v) + " MP4";
      b.appendChild(q);
      const dims = variantDims(v);
      if (dims) {
        const sub = document.createElement("span");
        sub.className = "xvd-sub";
        sub.textContent = dims.dims;
        b.appendChild(sub);
      }
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        closeMenu();
        download(btn, handle, id, v);
      });
      menu.appendChild(b);
    }

    const sep = document.createElement("div");
    sep.className = "xvd-menu-sep";
    menu.appendChild(sep);

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "xvd-menu-item xvd-menu-copy";
    copy.setAttribute("role", "menuitem");
    copy.textContent = "Copy video link";
    copy.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      closeMenu();
      copyText(variants[0].url);
      toast("Video link copied");
    });
    menu.appendChild(copy);

    document.body.appendChild(menu);
    menuEl = menu;

    const r = btn.getBoundingClientRect();
    const mw = menu.offsetWidth || 220;
    const mh = menu.offsetHeight || 160;
    let left = r.left + r.width / 2 - mw / 2;
    let top = r.bottom + 8;
    if (top + mh > window.innerHeight - 8) top = r.top - mh - 8;
    if (left + mw > window.innerWidth - 8) left = window.innerWidth - mw - 8;
    if (left < 8) left = 8;
    if (top < 8) top = 8;
    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(top) + "px";
  }

  // ---------- click handling ----------
  document.addEventListener(
    "click",
    async (ev) => {
      const t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest(".xvd-menu")) return;
      const btn = t.closest(".xvd-action-btn");
      if (!btn) {
        closeMenu();
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      const article = btn.closest("article");
      if (!article) return;
      const info = getTweetInfo(article);
      if (!info || !info.id) {
        toast("Couldn't find this post's id");
        return;
      }
      btn.classList.add("xvd-busy");
      const variants = await fetchVariants(info.id);
      btn.classList.remove("xvd-busy");
      if (!variants.length) {
        toast("No video link found for this post");
        return;
      }
      if (variants.length === 1) {
        download(btn, info.handle, info.id, variants[0]);
      } else {
        const pref = await readQualityPref();
        const picked = pickByPref(variants, pref);
        if (picked) {
          download(btn, info.handle, info.id, picked);
        } else {
          showMenu(btn, variants, info.handle, info.id);
        }
      }
    },
    true
  );

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") closeMenu();
  });
  window.addEventListener("scroll", closeMenu, true);
  window.addEventListener("resize", closeMenu);

  // ---------- observe DOM ----------
  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      addButtons();
    }, 250);
  }

  try {
    const mo = new MutationObserver(schedule);
    mo.observe(document.documentElement || document, { childList: true, subtree: true });
  } catch (e) {}
  setInterval(addButtons, 2000);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      addButtons();
      schedule();
    });
  } else {
    addButtons();
    schedule();
  }
})();
