// Runs in the PAGE JS context (main world), at document_start —
// earlier than any site script. Requires us to preserve: no globals the site could clash with.
(function () {
  "use strict";

  // 1) Stable fake device_id (the device is remembered between sessions)
  var DID_KEY = "mydu_unlock_device_id";
  var did = null;
  try { did = localStorage.getItem(DID_KEY); } catch (e) {}
  if (!did) {
    did = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : "d-" + Date.now() + "-" + Math.random().toString(36).slice(2);
    try { localStorage.setItem(DID_KEY, did); } catch (e2) {}
  }

  // 2) Rewrite device_info in outgoing JSON: platform: web -> android, substitute device_id
  function fixBody(body) {
    if (typeof body !== "string" || body.length < 12) return body;
    if (body.indexOf("device_info") === -1) return body;
    try {
      var j = JSON.parse(body);
      if (j && j.device_info && typeof j.device_info === "object") {
        if (j.device_info.platform === "web" || j.device_info.platform == null) {
          j.device_info.platform = "android";
        }
        if (!j.device_info.device_id) j.device_info.device_id = did;
        return JSON.stringify(j);
      }
    } catch (e) {}
    return body;
  }

  // 2.5) Observe native SPA schedule requests/responses so ui.js uses exact active studyYear/term/week
  var NATIVE_META_KEY = "mydu_native_schedule_meta";

  function emitScheduleMeta(meta) {
    if (!meta || (!meta.studyYear && !meta.term && !meta.weekNumber && !meta.currentWeek)) return;
    try {
      var prev = {};
      try { prev = JSON.parse(sessionStorage.getItem(NATIVE_META_KEY) || "{}"); } catch (e) {}
      var merged = Object.assign({}, prev, meta);
      sessionStorage.setItem(NATIVE_META_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent("mydu:native-schedule-meta", { detail: merged }));
    } catch (e) {}
  }

  function inspectScheduleRequest(url, body) {
    if (!url || String(url).indexOf("classSchedule") === -1) return;
    var found = {};
    try {
      var sp = new URL(String(url), location.origin).searchParams;
      if (sp.get("studyYear")) found.studyYear = String(sp.get("studyYear"));
      if (sp.get("term")) found.term = String(sp.get("term"));
      if (sp.get("weekNumber")) found.weekNumber = String(sp.get("weekNumber"));
    } catch (e) {}
    if (typeof body === "string" && body.indexOf("{") !== -1) {
      try {
        var j = JSON.parse(body);
        if (j && typeof j === "object") {
          if (j.studyYear != null) found.studyYear = String(j.studyYear);
          if (j.term != null) found.term = String(j.term);
          if (j.weekNumber != null) found.weekNumber = String(j.weekNumber);
          if (Array.isArray(j.filters)) {
            for (var i = 0; i < j.filters.length; i++) {
              var f = j.filters[i];
              if (!f || !f.id || f.value == null || f.value === "") continue;
              if (f.id === "studyYear") found.studyYear = String(f.value);
              else if (f.id === "term") found.term = String(f.value);
              else if (f.id === "weekNumber") found.weekNumber = String(f.value);
            }
          }
        }
      } catch (e) {}
    }
    emitScheduleMeta(found);
  }

  function inspectScheduleResponseText(url, txt) {
    if (!url || String(url).indexOf("classSchedule") === -1 || !txt) return;
    try {
      var j = JSON.parse(txt);
      var found = {};
      if (typeof j === "number" && j > 0) {
        found.currentWeek = String(j);
      } else if (j && typeof j === "object") {
        var cw = j.currentWeek != null ? j.currentWeek
          : (j.CurrentWeek != null ? j.CurrentWeek
          : (j.data && (j.data.currentWeek != null ? j.data.currentWeek : j.data.CurrentWeek)));
        if (cw != null && cw !== "") found.currentWeek = String(cw);
        var wn = j.weekNumber != null ? j.weekNumber
          : (j.WeekNumber != null ? j.WeekNumber
          : (j.data && (j.data.weekNumber != null ? j.data.weekNumber : j.data.WeekNumber)));
        if (wn != null && wn !== "") found.weekNumber = String(wn);
        if (j.studyYear != null) found.studyYear = String(j.studyYear);
        if (j.term != null) found.term = String(j.term);
      }
      emitScheduleMeta(found);
    } catch (e) {}
  }

  // XMLHttpRequest (axios goes through it by default — it was the one returning 403)
  var oOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this._myduUrl = url ? String(url) : "";
    return oOpen.apply(this, arguments);
  };

  var oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    try { body = fixBody(body); } catch (e) {}
    try {
      var reqUrl = this._myduUrl || "";
      if (reqUrl.indexOf("classSchedule") !== -1) {
        inspectScheduleRequest(reqUrl, body);
        this.addEventListener("load", function () {
          try {
            if (!this.responseType || this.responseType === "text") {
              inspectScheduleResponseText(reqUrl, this.responseText);
            }
          } catch (e) {}
        });
      }
    } catch (e) {}
    return oSend.call(this, body);
  };

  // fetch
  var oFetch = window.fetch;
  window.fetch = function () {
    var args = Array.prototype.slice.call(arguments);
    var fetchUrl = typeof args[0] === "string"
      ? args[0]
      : (args[0] && args[0].url ? args[0].url : "");
    var fetchBody = args.length >= 2 && args[1] && typeof args[1].body === "string" ? args[1].body : null;
    try { inspectScheduleRequest(fetchUrl, fetchBody); } catch (e) {}

    var p;
    if (args.length >= 2 && args[1] && typeof args[1].body === "string") {
      try { args[1] = Object.assign({}, args[1], { body: fixBody(args[1].body) }); } catch (e) {}
      p = oFetch.apply(window, args);
    } else if (args[0] instanceof Request && args[0].body &&
        args[0].method !== "GET" && args[0].method !== "HEAD") {
      var req = args[0];
      p = req.clone().text().then(function (txt) {
        try { inspectScheduleRequest(req.url, txt); } catch (e) {}
        var fixed = fixBody(txt);
        if (fixed !== txt) {
          return oFetch.call(window, new Request(req, { body: fixed }), args[1]);
        }
        return oFetch.call(window, req, args[1]);
      }).catch(function () {
        return oFetch.apply(window, args);
      });
    } else {
      p = oFetch.apply(window, args);
    }

    if (fetchUrl && String(fetchUrl).indexOf("classSchedule") !== -1 && p && typeof p.then === "function") {
      p.then(function (res) {
        try {
          if (res && res.clone) {
            res.clone().text().then(function (txt) {
              inspectScheduleResponseText(fetchUrl, txt);
            }).catch(function () {});
          }
        } catch (e) {}
      }).catch(function () {});
    }
    return p;
  };

  // ---------------------------------------------------------------------------
  // 3) Fake native side of the RN WebView bridge.
  // The site posts {id, method, payload} (ReactNativeWebView.postMessage),
  // and expects a response via window message event: {id, result} (JSON string).
  // ---------------------------------------------------------------------------

  var APP_ID = "9.9.9"; // truthy version — update checks consider null a reason for 'needUpdateApp'
  var notifCount = 0;

  function applyTitle(baseTitle) {
    var clean = String(baseTitle || "My DU").replace(/^\(\d+\)\s*/, "");
    document.title = notifCount > 0 ? "(" + notifCount + ") " + clean : clean;
  }

  function respond(id, result) {
    // Dispatch asynchronously so listener registration right after postMessage has time
    var payload = JSON.stringify({ id: id, result: result });
    setTimeout(function () {
      window.dispatchEvent(new MessageEvent("message", { data: payload }));
    }, 0);
  }

  function navTo(path) {
    if (!path) { location.assign("/mobile/menu"); return; }
    if (path[0] === "/") { location.assign(path); }       // relative to origin
    else if (/^https?:/i.test(path)) { window.open(path, "_blank", "noopener,noreferrer"); }
    else { location.assign("/" + String(path).replace(/^\/+/, "")); }
  }

  function performLogout() {
    try {
      localStorage.clear();
      sessionStorage.clear();
      if (did) localStorage.setItem(DID_KEY, did);
    } catch (e) {}
    location.assign("/login");
  }

  function pickFiles(isImage, payload) {
    return new Promise(function (resolve) {
      if (!document.body && !document.documentElement) {
        resolve(null);
        return;
      }
      var input = document.createElement("input");
      input.type = "file";
      input.style.cssText = "position:fixed;left:-9999px;top:-9999px;opacity:0;";
      if (payload && typeof payload.accept === "string") {
        input.accept = payload.accept;
      } else if (isImage) {
        input.accept = "image/*";
      }
      if (payload && payload.multiple) {
        input.multiple = true;
      }

      var settled = false;
      function finish(val) {
        if (settled) return;
        settled = true;
        window.removeEventListener("focus", onFocusBack, true);
        if (input.parentNode) input.parentNode.removeChild(input);
        resolve(val);
      }

      function readFile(file) {
        return new Promise(function (res) {
          var reader = new FileReader();
          reader.onload = function () {
            var dataUrl = String(reader.result || "");
            var commaIdx = dataUrl.indexOf(",");
            var base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : "";
            res({
              name: file.name,
              fileName: file.name,
              type: file.type || "application/octet-stream",
              mimeType: file.type || "application/octet-stream",
              size: file.size,
              uri: dataUrl,
              dataUrl: dataUrl,
              base64: base64,
            });
          };
          reader.onerror = function () { res(null); };
          reader.readAsDataURL(file);
        });
      }

      function onFocusBack() {
        setTimeout(function () {
          if (!settled && (!input.files || input.files.length === 0)) {
            finish(null);
          }
        }, 400);
      }

      input.addEventListener("change", function () {
        var list = input.files ? Array.prototype.slice.call(input.files) : [];
        if (list.length === 0) {
          finish(null);
          return;
        }
        Promise.all(list.map(readFile)).then(function (items) {
          var valid = items.filter(Boolean);
          if (valid.length === 0) finish(null);
          else if (input.multiple) finish(valid);
          else finish(valid[0]);
        });
      });

      input.addEventListener("cancel", function () {
        finish(null);
      });

      (document.body || document.documentElement).appendChild(input);
      window.addEventListener("focus", onFocusBack, true);
      try {
        input.click();
      } catch (e) {
        finish(null);
      }
    });
  }

  function triggerDownloadOrOpen(url, fileName) {
    if (typeof url !== "string" || !url) return false;
    var trimmed = url.trim();
    if (/^(https?:|blob:|data:)/i.test(trimmed)) {
      if (fileName || /^(blob:|data:)/i.test(trimmed)) {
        var a = document.createElement("a");
        a.href = trimmed;
        if (fileName) a.download = String(fileName);
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.style.display = "none";
        (document.body || document.documentElement).appendChild(a);
        a.click();
        setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 100);
        return true;
      }
      window.open(trimmed, "_blank", "noopener,noreferrer");
      return true;
    }
    if (trimmed[0] === "/") {
      window.open(trimmed, "_blank", "noopener,noreferrer");
      return true;
    }
    return false;
  }

  function handleAsync(method, payload) {
    switch (method) {
      case "navigate":
      case "navigatePush":
        navTo(payload && payload.path);
        return Promise.resolve(null);
      case "goBack":
        if (history.length > 1) history.back();
        else location.assign("/mobile/menu");
        return Promise.resolve(null);
      case "reloadApp":
        location.reload();
        return Promise.resolve(null);
      case "setHeaderTitle":
        if (payload != null) applyTitle(String(payload));
        return Promise.resolve(null);
      case "openLink":
      case "openExternalSystem": {
        var u = payload && (payload.url || payload.link || payload);
        if (typeof u === "string" && u) {
          if (/^https?:/i.test(u)) window.open(u, "_blank", "noopener,noreferrer");
          else navTo(u);
        }
        return Promise.resolve(null);
      }
      case "openFile": {
        var fileUrl = payload && (payload.url || payload.uri || payload.link || payload);
        var fileName = payload && (payload.fileName || payload.name);
        return Promise.resolve(triggerDownloadOrOpen(fileUrl, fileName));
      }
      case "shareFile": {
        var sUrl = payload && (payload.url || payload.uri || payload.link || (typeof payload === "string" ? payload : ""));
        var sName = payload && (payload.fileName || payload.name || payload.title);
        if (navigator.share && sUrl && /^https?:/i.test(sUrl)) {
          return navigator.share({ title: sName || "My DU", url: sUrl })
            .then(function () { return true; })
            .catch(function () { return triggerDownloadOrOpen(sUrl, sName); });
        }
        if (sUrl && triggerDownloadOrOpen(sUrl, sName)) {
          return Promise.resolve(true);
        }
        if (sUrl && navigator.clipboard && navigator.clipboard.writeText) {
          return navigator.clipboard.writeText(String(sUrl))
            .then(function () { return true; })
            .catch(function () { return false; });
        }
        return Promise.resolve(false);
      }
      case "uploadFile":
        return pickFiles(false, payload);
      case "uploadImage":
        return pickFiles(true, payload);
      case "updateNotificationCount": {
        var rawCount = payload && typeof payload === "object"
          ? (payload.count != null ? payload.count : payload.value)
          : payload;
        var parsedCount = parseInt(rawCount, 10);
        notifCount = isNaN(parsedCount) || parsedCount < 0 ? 0 : parsedCount;
        applyTitle(document.title);
        try {
          window.dispatchEvent(new CustomEvent("mydu:notification-count", { detail: notifCount }));
        } catch (e) {}
        return Promise.resolve(notifCount);
      }
      case "logout":
        performLogout();
        return Promise.resolve(null);
      case "getAppVersion":
        return Promise.resolve(APP_ID);
      case "getUserInfo":
        return Promise.resolve({});
      case "openCamera":
      case "scanQr":
      case "openSecuritySettings":
      case "tokensChanged":
      case "setTheme":
      case "changeLanguage":
        return Promise.resolve(null);
      default:
        return Promise.resolve(null);
    }
  }

  window.addEventListener("mydu:logout", function () {
    performLogout();
  });

  var rnwv = {
    postMessage: function (raw) {
      try {
        var m = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (m && (typeof m.id === "string" || typeof m.id === "number") && m.method) {
          handleAsync(m.method, m.payload).then(function (result) {
            respond(m.id, result);
          }, function () {
            respond(m.id, null);
          });
        }
      } catch (e) {
        console.error("[MyDU-unlock] bridge parse error:", e);
      }
    },
  };
  try {
    Object.defineProperty(window, "ReactNativeWebView", {
      value: Object.freeze(rnwv),
      configurable: false,
      writable: false,
    });
  } catch (e) {
    try { window.ReactNativeWebView = rnwv; } catch (e2) {}
  }
})();
