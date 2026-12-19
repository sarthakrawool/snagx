// SnagX — popup logic
(function () {
  "use strict";

  var QUALITY_KEY = "snagx_quality";
  var HINTS = {
    ask: "Shows a menu with every quality.",
    best: "Always grabs the highest quality MP4 (usually 720p).",
    "720p": "Prefers 720p \u2014 falls back to the best available.",
    "480p": "Prefers 480p \u2014 falls back to the best available.",
    "320p": "Prefers 320p \u2014 falls back to the best available."
  };

  function api() {
    try {
      return typeof chrome !== "undefined" ? chrome : null;
    } catch (e) {
      return null;
    }
  }

  var seg = document.getElementById("seg");
  var hint = document.getElementById("hint");
  var ver = document.getElementById("ver");
  var recentUl = document.getElementById("recent");
  var openFolderBtn = document.getElementById("openFolder");
  var repoLink = document.getElementById("repo");

  // ---- version ----
  try {
    var c = api();
    if (c && c.runtime && c.runtime.getManifest) {
      var mf = c.runtime.getManifest();
      if (mf && mf.version) ver.textContent = "v" + mf.version;
    }
  } catch (e) {}

  // ---- quality preference ----
  function setActive(q) {
    if (!HINTS[q]) q = "ask";
    var btns = seg.querySelectorAll("button[data-q]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("on", btns[i].getAttribute("data-q") === q);
    }
    hint.textContent = HINTS[q];
  }

  seg.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest("button[data-q]") : null;
    if (!b) return;
    var q = b.getAttribute("data-q");
    setActive(q);
    try {
      var c = api();
      if (c && c.storage && c.storage.local) {
        c.storage.local.set({ "snagx_quality": q });
      }
    } catch (e) {}
  });

  try {
    var c = api();
    if (c && c.storage && c.storage.local) {
      c.storage.local.get([QUALITY_KEY], function (res) {
        var err = c.runtime && c.runtime.lastError;
        setActive(!err && res && res[QUALITY_KEY] ? res[QUALITY_KEY] : "ask");
      });
    } else {
      setActive("ask");
    }
  } catch (e) {
    setActive("ask");
  }

  // ---- recent downloads ----
  function baseName(p) {
    var s = String(p || "");
    var i = s.lastIndexOf("/");
    return i >= 0 ? s.slice(i + 1) : s;
  }

  function relTime(ms) {
    if (!ms) return "";
    var diff = Math.max(0, Date.now() - Number(ms));
    var min = Math.floor(diff / 60000);
    if (min < 1) return "just now";
    if (min < 60) return min + "m ago";
    var h = Math.floor(min / 60);
    if (h < 24) return h + "h ago";
    var d = Math.floor(h / 24);
    return d + "d ago";
  }

  function renderRecent(items) {
    recentUl.innerHTML = "";
    if (!items || !items.length) {
      var empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "Nothing yet \u2014 snag your first video.";
      recentUl.appendChild(empty);
      return;
    }
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var li = document.createElement("li");
      var nm = document.createElement("span");
      nm.className = "fn";
      nm.textContent = baseName(it.filename);
      nm.title = baseName(it.filename);
      var tm = document.createElement("span");
      tm.className = "tm";
      tm.textContent = relTime(it.startTime);
      li.appendChild(nm);
      li.appendChild(tm);
      recentUl.appendChild(li);
    }
  }

  try {
    var c = api();
    if (c && c.downloads && c.downloads.search) {
      c.downloads.search({ limit: 40, orderBy: ["-startTime"] }, function (items) {
        var err = c.runtime && c.runtime.lastError;
        var list = !err && Array.isArray(items) ? items : [];
        var ours = list.filter(function (it) {
          var name = baseName(it && it.filename);
          if (!/\.mp4$/i.test(name)) return false;
          var byId = it && it.byExtensionId;
          if (byId && c.runtime && c.runtime.id) return byId === c.runtime.id;
          return /_\d+_(?:\d+p|\d+ kbps|MP4)\.mp4$/i.test(name);
        });
        renderRecent(ours.slice(0, 3));
      });
    } else {
      renderRecent([]);
    }
  } catch (e) {
    renderRecent([]);
  }

  // ---- open downloads folder ----
  openFolderBtn.addEventListener("click", function () {
    try {
      var c = api();
      if (c && c.downloads && c.downloads.showDefaultFolder) {
        c.downloads.showDefaultFolder();
      }
    } catch (e) {}
  });
  try {
    var c2 = api();
    if (!(c2 && c2.downloads && c2.downloads.showDefaultFolder)) {
      openFolderBtn.style.display = "none";
    }
  } catch (e) {}

  // ---- repo link ----
  repoLink.addEventListener("click", function (ev) {
    ev.preventDefault();
    var url = repoLink.getAttribute("href");
    try {
      var c = api();
      if (c && c.tabs && c.tabs.create) {
        c.tabs.create({ url: url });
        return;
      }
    } catch (e) {}
    window.open(url, "_blank", "noopener");
  });
})();
