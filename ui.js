/* My DU Web Unlock v1.2.0 — UI layer (isolated world, document_start)
 * 1) Configurable landing redirect (/ and /mobile on my-du -> /schedule)
 * 2) Collapsible left sidebar with profile/notifications, Ctrl+K search, quick links & logout
 * 3) Weekly schedule table: week switcher, live now/next highlight, .ics export, quick filters
 * 4) learn.astanait: online-lesson toggle pill, deadline highlighting, past-week auto-collapse
 */
(function () {
  "use strict";

  const HOST_MYDU = location.hostname === "my-du.astanait.edu.kz";
  const HOST_LEARN = location.hostname === "learn.astanait.edu.kz";
  const EXT_API = typeof browser !== "undefined" ? browser : chrome;
  const FAST_PREFS_KEY = "mydu_unlock_fast_prefs";

  const DEFAULT_SETTINGS = {
    shiftPreset: "afternoon",
    rangeStart: "12:00",
    rangeEnd: "19:50",
    showAllLessons: false,
    showOnlineLessons: false,
    hideLearnOnline: true,
    collapsePastWeeksLearn: true,
    autoRedirect: true,
    showSidebar: true,
    sidebarCollapsed: false,
    studyYear: "",
    term: "",
  };

  function readFastPrefs() {
    try {
      const raw = localStorage.getItem(FAST_PREFS_KEY);
      return raw ? Object.assign({}, DEFAULT_SETTINGS, JSON.parse(raw)) : Object.assign({}, DEFAULT_SETTINGS);
    } catch (e) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  function writeFastPrefs(cfg) {
    try {
      localStorage.setItem(FAST_PREFS_KEY, JSON.stringify({
        autoRedirect: Boolean(cfg.autoRedirect),
        showSidebar: Boolean(cfg.showSidebar),
        sidebarCollapsed: Boolean(cfg.sidebarCollapsed),
      }));
    } catch (e) {}
  }

  let settings = readFastPrefs();

  /* ---------------- 1) Landing redirect (only on my-du) ---------------- */
  if (HOST_MYDU && settings.autoRedirect && (location.pathname === "/" || location.pathname === "/mobile")) {
    location.replace("/schedule");
    return;
  }

  /* ---------------- Helpers ---------------- */
  function getExtVersion() {
    try {
      return (EXT_API && EXT_API.runtime && EXT_API.runtime.getManifest().version) || "1.2.0";
    } catch (e) {
      return "1.2.0";
    }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHttpUrl(raw) {
    if (typeof raw !== "string" || !raw.trim()) return null;
    try {
      const u = new URL(raw.trim(), location.origin);
      return (u.protocol === "http:" || u.protocol === "https:") ? u.href : null;
    } catch (e) {
      return null;
    }
  }

  function saveSettingPatch(patch) {
    settings = Object.assign({}, settings, patch);
    writeFastPrefs(settings);
    try {
      if (EXT_API && EXT_API.storage && EXT_API.storage.local) {
        EXT_API.storage.local.set(patch);
      }
    } catch (e) {}
  }

  function parseMinutes(hhmm) {
    const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
    return h * 60 + mm;
  }

  function parseTimeSpan(title) {
    const matches = [...String(title || "").matchAll(/(\d{1,2}):(\d{2})/g)];
    if (matches.length === 0) return null;
    const start = parseInt(matches[0][1], 10) * 60 + parseInt(matches[0][2], 10);
    const end = matches.length >= 2
      ? parseInt(matches[1][1], 10) * 60 + parseInt(matches[1][2], 10)
      : start + 50;
    return { start, end };
  }

  function formatDuration(mins) {
    const m = Math.max(0, Math.round(mins));
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? `${h}h ${rem}m` : `${h}h`;
  }

  /* ---------------- Profile detection from storage / JWT ---------------- */
  function decodeJwtPayload(token) {
    try {
      const parts = String(token || "").split(".");
      if (parts.length !== 3) return null;
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const pad = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
      const bytes = Uint8Array.from(atob(pad), c => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return null;
    }
  }

  function readUserProfile() {
    const storages = [];
    try { storages.push(localStorage); } catch (e) {}
    try { storages.push(sessionStorage); } catch (e) {}

    for (const st of storages) {
      let keys = [];
      try { keys = Object.keys(st); } catch (e) { continue; }
      for (const k of keys) {
        if (k === FAST_PREFS_KEY) continue;
        let raw = "";
        try { raw = st.getItem(k) || ""; } catch (e) { continue; }
        if (!raw) continue;

        if (raw.startsWith("{")) {
          try {
            const obj = JSON.parse(raw);
            const u = obj.user || obj.profile || obj;
            const name = u.fullName || u.fullname || u.name ||
              [u.lastName || u.surname, u.firstName || u.givenName].filter(Boolean).join(" ");
            const sub = u.email || u.username || u.groupName || "";
            if (name && typeof name === "string" && name.length >= 2) {
              return { name: name.trim(), sub: String(sub || "").trim() };
            }
          } catch (e) {}
        }

        if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(raw)) {
          const claims = decodeJwtPayload(raw);
          if (claims) {
            const name = claims.name || claims.fullName ||
              [claims.family_name, claims.given_name].filter(Boolean).join(" ") ||
              claims.preferred_username || claims.email;
            if (name && typeof name === "string") {
              return {
                name: name.trim(),
                sub: String(claims.email && claims.email !== name ? claims.email : "").trim(),
              };
            }
          }
        }
      }
    }
    return { name: "Student", sub: "My DU" };
  }

  /* ---------------- Sidebar + Weekly Table Styles ---------------- */
  const ICONS = {
    brand: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
    collapse: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/></svg>`,
    expand: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/></svg>`,
    search: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
    dorm: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>`,
    calendar: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
    schedule: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
    docs: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/></svg>`,
    apps: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`,
    iup: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
    advisor: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    survey: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
    ext: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg>`,
    logout: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/></svg>`,
    download: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/></svg>`,
    pin: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`,
    user: `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  };

  const SIDEBAR_ITEMS = [
    { label: "Dormitory",             path: "/dormitory",             icon: ICONS.dorm },
    { label: "Academic calendar",     path: "/academic-calendar",     icon: ICONS.calendar },
    { label: "Class schedule",        path: "/schedule",              icon: ICONS.schedule },
    { label: "Documents for review",  path: "/confirm-documents",     icon: ICONS.docs },
    { label: "Applications",          path: "/student-applications",  icon: ICONS.apps },
    { label: "Individual Study Plan", path: "/iup",                   icon: ICONS.iup },
    { label: "Peer Advisor",          path: null, note: "app",        icon: ICONS.advisor },
    { label: "AI-Survey",             path: null, note: "app",        icon: ICONS.survey },
  ];

  const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const CSS_MYDU = `
@media (max-width: 1023px) {
  #myduSidebar, #myduSidebarTogglePill { display: none !important; }
}
#myduSidebar {
  position: fixed; left: 0; top: 0; bottom: 0; width: 236px; z-index: 9500;
  background: linear-gradient(180deg, #13161c 0%, #0f1116 100%);
  color: #e8eaee;
  display: flex; flex-direction: column; gap: 3px; padding: 14px 10px 12px;
  border-right: 1px solid rgba(255,255,255,.075);
  font-family: Inter, Roboto, system-ui, -apple-system, sans-serif;
  box-sizing: border-box;
  -webkit-font-smoothing: antialiased;
  transform: translateX(0);
  opacity: 1;
  visibility: visible;
  will-change: transform, opacity;
}
html.mydu-anim #myduSidebar {
  transition: transform .26s cubic-bezier(.22, 1, .36, 1), opacity .2s ease, visibility 0s linear 0s;
}
html.mydu-collapsed #myduSidebar {
  transform: translateX(-100%);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
}
html.mydu-anim.mydu-collapsed #myduSidebar {
  transition: transform .22s cubic-bezier(.4, 0, .2, 1), opacity .16s ease, visibility 0s linear .22s;
}
html.mydu-no-sidebar #myduSidebar { display: none !important; }

#myduSidebarTogglePill {
  position: fixed; left: 12px; top: 12px; z-index: 9501;
  display: inline-flex; align-items: center; gap: 7px;
  background: rgba(19,22,28,.94); color: #eef0f4;
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255,255,255,.12); border-radius: 10px;
  padding: 6px 11px; font-size: 12px; font-weight: 600; cursor: pointer;
  font-family: Inter, Roboto, system-ui, sans-serif;
  box-shadow: 0 6px 18px rgba(0,0,0,.35);
  opacity: 0;
  transform: translateX(-10px) scale(.94);
  visibility: hidden;
  pointer-events: none;
}
html.mydu-anim #myduSidebarTogglePill {
  transition: opacity .16s ease, transform .2s cubic-bezier(.22, 1, .36, 1), visibility 0s linear .2s, background .15s ease, border-color .15s ease;
}
#myduSidebarTogglePill:hover { background: #1c2029; border-color: rgba(255,255,255,.22); }
html.mydu-collapsed #myduSidebarTogglePill {
  opacity: 1;
  transform: translateX(0) scale(1);
  visibility: visible;
  pointer-events: auto;
}
html.mydu-anim.mydu-collapsed #myduSidebarTogglePill {
  transition: opacity .2s ease .1s, transform .24s cubic-bezier(.22, 1, .36, 1) .1s, visibility 0s linear .1s, background .15s ease, border-color .15s ease;
}
html.mydu-no-sidebar #myduSidebarTogglePill { display: none !important; }
@media (prefers-reduced-motion: reduce) {
  html.mydu-anim #myduSidebar,
  html.mydu-anim #myduSidebarTogglePill,
  html.mydu-anim > body > #app > [class*="AppShell-root"] { transition: none !important; }
}

#myduSidebar .mydu-head-row {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 0 4px 10px 6px;
}
#myduSidebar .mydu-brand {
  display: flex; align-items: center; gap: 8px;
  font-size: 14.5px; font-weight: 700; letter-spacing: -.01em; color: #f3f5f8;
}
#myduSidebar .mydu-brand-mark {
  width: 24px; height: 24px; border-radius: 7px;
  display: inline-flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #5b7cfa 0%, #3b5bdb 100%);
  color: #fff; box-shadow: 0 2px 8px rgba(76, 110, 245, .35);
}
#myduSidebar .mydu-brand-tag {
  font-size: 9.5px; font-weight: 700; letter-spacing: .05em;
  padding: 1px 5px; border-radius: 4px;
  background: rgba(91,124,250,.15); color: #8da6ff;
  border: 1px solid rgba(91,124,250,.28);
}
#myduSidebar .mydu-collapse-btn {
  display: inline-flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.08);
  color: #9aa2b2; border-radius: 7px; width: 28px; height: 26px;
  cursor: pointer; padding: 0;
  transition: background .15s ease, color .15s ease, border-color .15s ease;
}
#myduSidebar .mydu-collapse-btn:hover { background: rgba(255,255,255,.1); border-color: rgba(255,255,255,.16); color: #fff; }

#myduSidebar .mydu-profile {
  display: flex; align-items: center; gap: 9px;
  padding: 8px 9px; margin: 0 0 8px; border-radius: 10px;
  background: rgba(255,255,255,.035); border: 1px solid rgba(255,255,255,.07);
}
#myduSidebar .mydu-avatar {
  width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 11.5px; font-weight: 700; letter-spacing: .02em;
  background: rgba(91,124,250,.18); color: #a5b8ff;
  border: 1px solid rgba(91,124,250,.3);
}
#myduSidebar .mydu-profile-info { min-width: 0; flex: 1; }
#myduSidebar .mydu-profile-name {
  font-size: 12.5px; font-weight: 600; color: #f1f3f5;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
#myduSidebar .mydu-profile-sub {
  font-size: 10.5px; color: #7e8696;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
#myduSidebar .mydu-notif-pill {
  flex-shrink: 0; font-size: 10.5px; font-weight: 700;
  padding: 2px 7px; border-radius: 999px;
  background: #4c6ef5; color: #fff;
}
#myduSidebar .mydu-notif-pill.is-zero { display: none; }

#myduSidebar .mydu-search-wrap { position: relative; margin: 0 0 8px; }
#myduSidebar .mydu-search-ico {
  position: absolute; left: 10px; top: 50%; transform: translateY(-50%);
  color: #6f7787; display: inline-flex; pointer-events: none;
}
#myduSidebar .mydu-search {
  width: 100%; box-sizing: border-box; background: rgba(255,255,255,.045);
  border: 1px solid rgba(255,255,255,.085); color: #eef0f4; border-radius: 9px;
  padding: 7px 46px 7px 30px; font-size: 12.5px; outline: none;
  transition: border-color .15s ease, background .15s ease, box-shadow .15s ease;
}
#myduSidebar .mydu-search:focus {
  background: rgba(255,255,255,.065);
  border-color: rgba(91,124,250,.75);
  box-shadow: 0 0 0 3px rgba(91,124,250,.15);
}
#myduSidebar .mydu-search::placeholder { color: #6f7787; }
#myduSidebar .mydu-kbd {
  position: absolute; right: 7px; top: 50%; transform: translateY(-50%);
  font-size: 10px; font-weight: 600; padding: 2px 5px; border-radius: 5px;
  background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.08);
  color: #8b93a5; pointer-events: none;
}

#myduSidebar .mydu-nav {
  display: flex; flex-direction: column; gap: 2px;
  overflow-y: auto; padding-right: 1px;
}
#myduSidebar a.mydu-item, #myduSidebar div.mydu-item {
  position: relative; display: flex; align-items: center; gap: 9px;
  color: #b4bccb; text-decoration: none; font-size: 13px; font-weight: 500;
  padding: 8px 10px; border-radius: 8px; cursor: pointer; line-height: 1.2;
  transition: background .14s ease, color .14s ease;
}
#myduSidebar .mydu-item-ico {
  display: inline-flex; align-items: center; justify-content: center;
  flex-shrink: 0; opacity: .78;
}
#myduSidebar a.mydu-item:hover { background: rgba(255,255,255,.06); color: #fff; }
#myduSidebar a.mydu-item:hover .mydu-item-ico { opacity: 1; }
#myduSidebar a.mydu-item.active {
  background: rgba(91,124,250,.16);
  color: #fff; font-weight: 600;
  box-shadow: inset 0 0 0 1px rgba(91,124,250,.28);
}
#myduSidebar a.mydu-item.active::before {
  content: ""; position: absolute; left: 0; top: 6px; bottom: 6px; width: 3px;
  border-radius: 0 3px 3px 0; background: #6b8afd;
}
#myduSidebar a.mydu-item.active .mydu-item-ico { color: #8da6ff; opacity: 1; }
#myduSidebar .mydu-disabled { opacity: .42; cursor: default; }
#myduSidebar .mydu-badge {
  margin-left: auto; font-size: 9.5px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em;
  padding: 2px 5px; border-radius: 5px;
  background: rgba(255,255,255,.07); color: #9aa2b2;
}

#myduSidebar .mydu-bottom {
  margin-top: auto; padding-top: 10px;
  border-top: 1px solid rgba(255,255,255,.075);
  display: flex; flex-direction: column; gap: 8px;
}
#myduSidebar .mydu-quick-links {
  display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
}
#myduSidebar .mydu-qbtn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  padding: 6px 8px; border-radius: 8px; font-size: 11.5px; font-weight: 600;
  color: #c8cfdc; background: rgba(255,255,255,.045);
  border: 1px solid rgba(255,255,255,.08); text-decoration: none; cursor: pointer;
  transition: background .14s ease, border-color .14s ease, color .14s ease;
}
#myduSidebar .mydu-qbtn:hover { background: rgba(255,255,255,.095); border-color: rgba(255,255,255,.16); color: #fff; }
#myduSidebar .mydu-footer-row {
  display: flex; align-items: center; justify-content: space-between;
  padding: 0 2px; font-size: 11px; color: #676f7e;
}
#myduSidebar .mydu-logout-btn {
  display: inline-flex; align-items: center; gap: 4px;
  background: rgba(248,113,113,.08); border: 1px solid rgba(248,113,113,.2);
  color: #f89696; border-radius: 6px;
  font-size: 11px; font-weight: 600; cursor: pointer; padding: 3px 8px;
  transition: background .14s ease, color .14s ease, border-color .14s ease;
}
#myduSidebar .mydu-logout-btn:hover { background: rgba(248,113,113,.18); border-color: rgba(248,113,113,.38); color: #fecaca; }

@media (min-width: 1024px) {
  html.mydu-anim > body > #app > [class*="AppShell-root"] {
    transition: padding-left .26s cubic-bezier(.22, 1, .36, 1) !important;
  }
  html.mydu-on:not(.mydu-collapsed):not(.mydu-no-sidebar) > body > #app > [class*="AppShell-root"] { padding-left: 236px !important; }
  html.mydu-on.mydu-collapsed > body > #app > [class*="AppShell-root"],
  html.mydu-on.mydu-no-sidebar > body > #app > [class*="AppShell-root"] { padding-left: 0 !important; }
  html.mydu-on [class*="bottomBar"], html.mydu-on .mydu-bottombar { display: none !important; }
}
.mydu-native-hidden { display: none !important; }

/* ---- weekly table & toolbar ---- */
#myduWeekTableWrap { padding: 18px 16px 40px; font-family: Inter, Roboto, system-ui, sans-serif; box-sizing: border-box; }
.mydu-toolbar {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 10px; margin: 0 0 14px; padding: 10px 12px;
  border-radius: 12px;
  background: rgba(125,125,125,.07);
  border: 1px solid rgba(125,125,125,.18);
}
.mydu-toolbar-left, .mydu-toolbar-right {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
}
.mydu-toolbar h3 { margin: 0 2px 0 0; font-size: 15px; font-weight: 700; letter-spacing: -.01em; }
.mydu-btn-group {
  display: inline-flex; align-items: center;
  border: 1px solid rgba(125,125,125,.24); border-radius: 8px;
  overflow: hidden; background: rgba(125,125,125,.06);
}
.mydu-btn-group .mydu-btn {
  border: none; border-radius: 0; background: transparent;
  border-right: 1px solid rgba(125,125,125,.2);
}
.mydu-btn-group .mydu-btn:last-child { border-right: none; }
.mydu-btn {
  display: inline-flex; align-items: center; gap: 5px;
  background: rgba(125,125,125,.11); color: inherit;
  border: 1px solid rgba(125,125,125,.24); border-radius: 8px;
  padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer;
  line-height: 1.25; transition: background .14s ease, border-color .14s ease;
}
.mydu-btn option {
  background: var(--mantine-color-body, #181b21);
  color: var(--mantine-color-text, #e8eaee);
}
.mydu-btn:hover:not(:disabled) { background: rgba(125,125,125,.2); }
.mydu-btn:disabled { opacity: .38; cursor: default; }
.mydu-pill-toggle {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 10px; border-radius: 8px; font-size: 12px; font-weight: 500; cursor: pointer;
  border: 1px solid rgba(125,125,125,.22); background: rgba(125,125,125,.06);
  user-select: none; line-height: 1.25;
  transition: background .14s ease, border-color .14s ease;
}
.mydu-pill-toggle:hover { background: rgba(125,125,125,.14); }
.mydu-pill-toggle.is-on {
  background: rgba(91,124,250,.16);
  border-color: rgba(91,124,250,.4);
  color: #b7c8ff;
}
.mydu-pill-toggle input { margin: 0; accent-color: #5b7cfa; cursor: pointer; }
.mydu-live-chip {
  font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
  background: rgba(91,124,250,.14); color: #8da6ff; border: 1px solid rgba(91,124,250,.32);
}
.mydu-live-chip.is-now {
  background: rgba(16,185,129,.15); color: #20d498; border-color: rgba(16,185,129,.35);
}

.mydu-table-card {
  border-radius: 14px;
  border: 1px solid rgba(125,125,125,.2);
  background: rgba(125,125,125,.03);
  overflow: hidden;
}
.mydu-table-scroll {
  width: 100%;
  overflow-x: auto;
}
#myduWeekTable {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  background: transparent;
}
#myduWeekTable thead th {
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .02em;
  padding: 10px 10px;
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--mantine-color-dark-7, #171a21);
  border-bottom: 1px solid rgba(125,125,125,.22);
  border-right: 1px solid rgba(125,125,125,.12);
}
#myduWeekTable thead th:last-child { border-right: none; }
#myduWeekTable thead th.mydu-today {
  background: rgba(91,124,250,.18);
  color: #b7c8ff;
}
#myduWeekTable .mydu-today-dot {
  display: inline-block; width: 6px; height: 6px; border-radius: 50%;
  background: #6b8afd; margin-left: 5px; vertical-align: middle;
}
#myduWeekTable tbody th {
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
  min-width: 68px;
  width: 68px;
  padding: 10px 10px 10px 12px;
  border-bottom: 1px solid rgba(125,125,125,.14);
  border-right: 1px solid rgba(125,125,125,.16);
  background: rgba(125,125,125,.04);
  font-variant-numeric: tabular-nums;
}
#myduWeekTable .mydu-time-start { display: block; font-size: 12.5px; font-weight: 700; line-height: 1.2; }
#myduWeekTable .mydu-time-end { display: block; font-size: 11px; font-weight: 500; opacity: .55; margin-top: 2px; }
#myduWeekTable tbody td {
  padding: 6px;
  vertical-align: top;
  font-size: 12.5px;
  min-width: 146px;
  border-bottom: 1px solid rgba(125,125,125,.14);
  border-right: 1px solid rgba(125,125,125,.12);
}
#myduWeekTable tbody td:last-child { border-right: none; }
#myduWeekTable tbody tr:last-child th,
#myduWeekTable tbody tr:last-child td { border-bottom: none; }
#myduWeekTable td.mydu-today { background: rgba(91,124,250,.045); }
#myduWeekTable td.mydu-now { background: rgba(16,185,129,.08) !important; }
#myduWeekTable td.mydu-next { background: rgba(245,158,11,.07) !important; }

#myduWeekTable .mydu-cell-stack {
  display: flex; flex-direction: column; gap: 6px;
}
#myduWeekTable .mydu-lesson {
  padding: 8px 9px;
  border-radius: 9px;
  background: rgba(125,125,125,.08);
  border: 1px solid rgba(125,125,125,.16);
  border-left: 3px solid #6b7280;
  transition: background .14s ease, border-color .14s ease;
}
#myduWeekTable .mydu-lesson:hover { background: rgba(125,125,125,.13); }
#myduWeekTable .mydu-lesson.kind-lecture { border-left-color: #5b7cfa; }
#myduWeekTable .mydu-lesson.kind-practice { border-left-color: #2dd4bf; }
#myduWeekTable .mydu-lesson.kind-lab { border-left-color: #a78bfa; }

#myduWeekTable td.mydu-now .mydu-lesson {
  background: rgba(16,185,129,.13);
  border-color: rgba(16,185,129,.42);
  border-left-color: #10b981;
}
#myduWeekTable td.mydu-next .mydu-lesson {
  background: rgba(245,158,11,.11);
  border-color: rgba(245,158,11,.42);
  border-left-color: #f59e0b;
}

#myduWeekTable .mydu-lesson-top {
  display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 5px;
}
#myduWeekTable .mydu-type-badge {
  display: inline-block; font-size: 10px; font-weight: 700; letter-spacing: .02em;
  padding: 1px 6px; border-radius: 5px;
  background: rgba(125,125,125,.18); color: inherit; opacity: .88;
}
#myduWeekTable .mydu-lesson.kind-lecture .mydu-type-badge { background: rgba(91,124,250,.18); color: #9db4ff; opacity: 1; }
#myduWeekTable .mydu-lesson.kind-practice .mydu-type-badge { background: rgba(45,212,191,.15); color: #5eead4; opacity: 1; }
#myduWeekTable .mydu-lesson.kind-lab .mydu-type-badge { background: rgba(167,139,250,.18); color: #c4b5fd; opacity: 1; }

#myduWeekTable .mydu-slot-badge {
  display: inline-block; font-size: 10px; font-weight: 700;
  padding: 1px 6px; border-radius: 5px; margin-bottom: 2px; align-self: flex-start;
}
#myduWeekTable .mydu-slot-badge.is-now { background: rgba(16,185,129,.22); color: #20d498; }
#myduWeekTable .mydu-slot-badge.is-next { background: rgba(245,158,11,.22); color: #fbbf24; }
#myduWeekTable .mydu-subject { font-weight: 650; font-size: 12.5px; line-height: 1.32; margin-bottom: 5px; }
#myduWeekTable .mydu-meta-row {
  display: flex; align-items: flex-start; gap: 5px;
  color: var(--mantine-color-dimmed, #8b93a5); font-size: 11px; line-height: 1.3;
  margin-top: 2px;
}
#myduWeekTable .mydu-meta-ico { flex-shrink: 0; margin-top: 1px; opacity: .75; display: inline-flex; }
#myduWeekTable .mydu-meta { color: var(--mantine-color-dimmed, #8b93a5); font-size: 11.5px; }
#myduWeekTable .mydu-online {
  display: inline-block; font-size: 10px; font-weight: 700;
  padding: 1px 6px; border-radius: 5px;
  background: rgba(16,185,129,.16); color: #20d498;
}
#myduWeekTable a.mydu-online-link {
  display: inline-flex; align-items: center; gap: 4px; margin-top: 5px;
  font-size: 11px; font-weight: 600; color: #8da6ff;
  text-decoration: none; padding: 2px 7px; border-radius: 5px;
  background: rgba(91,124,250,.13); border: 1px solid rgba(91,124,250,.28);
}
#myduWeekTable a.mydu-online-link:hover { background: rgba(91,124,250,.22); }
.mydu-legend {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
  margin-top: 10px; padding: 0 2px; font-size: 11px;
  color: var(--mantine-color-dimmed, #8b93a5);
}
.mydu-legend-items { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; }
.mydu-legend-item { display: inline-flex; align-items: center; gap: 6px; }
.mydu-legend-dot { width: 8px; height: 8px; border-radius: 3px; display: inline-block; }
`;

  const CSS_LEARN = `
#myduLearnTogglePill {
  position: fixed; right: 16px; bottom: 16px; z-index: 9500;
  background: rgba(18,20,24,.94); color: #e8eaee;
  border: 1px solid rgba(255,255,255,.16); border-radius: 999px;
  padding: 7px 13px; font-size: 12px; font-weight: 600; cursor: pointer;
  font-family: Roboto, Inter, system-ui, sans-serif;
  box-shadow: 0 6px 18px rgba(0,0,0,.35);
}
#myduLearnTogglePill:hover { background: rgba(34,38,46,.98); }
.mydu-due-badge {
  display: inline-block; margin-left: 6px; padding: 1px 6px;
  border-radius: 5px; font-size: 10.5px; font-weight: 700; vertical-align: middle;
}
.mydu-due-badge.is-soon { background: rgba(245,158,11,.2); color: #d97706; border: 1px solid rgba(245,158,11,.45); }
.mydu-due-badge.is-over { background: rgba(239,68,68,.18); color: #dc2626; border: 1px solid rgba(239,68,68,.45); }
.mydu-week-collapsed-note {
  display: inline-block; margin-left: 8px; padding: 2px 7px; border-radius: 5px;
  font-size: 11px; font-weight: 600; cursor: pointer;
  background: rgba(125,125,125,.14); color: inherit; opacity: .78;
}
.mydu-week-collapsed-note:hover { opacity: 1; }
`;

  function applyLayoutClasses(animate) {
    if (!HOST_MYDU) return;
    const root = document.documentElement;
    if (!root) return;
    if (animate) root.classList.add("mydu-anim");
    root.classList.add("mydu-on");
    root.classList.toggle("mydu-no-sidebar", !settings.showSidebar);
    root.classList.toggle("mydu-collapsed", Boolean(settings.sidebarCollapsed));
  }

  function injectStylesOnce() {
    if (HOST_MYDU) {
      applyLayoutClasses();
      if (document.getElementById("myduStyles")) return;
      const target = document.head || document.documentElement;
      if (!target) return;
      const st = document.createElement("style");
      st.id = "myduStyles";
      st.textContent = CSS_MYDU;
      target.appendChild(st);
    } else if (HOST_LEARN) {
      if (document.getElementById("myduLearnStyles")) return;
      const target = document.head || document.documentElement;
      if (!target) return;
      const st = document.createElement("style");
      st.id = "myduLearnStyles";
      st.textContent = CSS_LEARN;
      target.appendChild(st);
    }
  }

  let sidebarNotifCount = 0;

  function getInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "DU";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function updateSidebarProfileAndNotif() {
    const sb = document.getElementById("myduSidebar");
    if (!sb) return;
    const prof = readUserProfile();
    const avatarEl = sb.querySelector(".mydu-avatar");
    const nameEl = sb.querySelector(".mydu-profile-name");
    const subEl = sb.querySelector(".mydu-profile-sub");
    const pillEl = sb.querySelector(".mydu-notif-pill");
    if (avatarEl) avatarEl.textContent = getInitials(prof.name);
    if (nameEl) nameEl.textContent = prof.name;
    if (subEl) subEl.textContent = prof.sub || "Astana IT University";
    if (pillEl) {
      pillEl.textContent = sidebarNotifCount > 0 ? `${sidebarNotifCount}` : "0";
      pillEl.classList.toggle("is-zero", sidebarNotifCount <= 0);
    }
  }

  function injectSidebar() {
    if (!HOST_MYDU) return;
    injectStylesOnce();
    if (!document.body) return;

    if (!document.getElementById("myduSidebarTogglePill")) {
      const pill = document.createElement("button");
      pill.id = "myduSidebarTogglePill";
      pill.type = "button";
      pill.title = "Expand sidebar";
      pill.innerHTML = `${ICONS.expand}<span>My DU</span>`;
      pill.addEventListener("click", () => {
        saveSettingPatch({ sidebarCollapsed: false });
        applyLayoutClasses(true);
      });
      document.body.appendChild(pill);
    }

    if (document.getElementById("myduSidebar")) {
      updateSidebarProfileAndNotif();
      return;
    }

    const prof = readUserProfile();
    const sb = document.createElement("div");
    sb.id = "myduSidebar";
    sb.innerHTML = `
      <div class="mydu-head-row">
        <div class="mydu-brand">
          <span class="mydu-brand-mark">${ICONS.brand}</span>
          <span>My DU</span>
          <span class="mydu-brand-tag">WEB</span>
        </div>
        <button class="mydu-collapse-btn" type="button" title="Collapse sidebar">${ICONS.collapse}</button>
      </div>
      <div class="mydu-profile">
        <div class="mydu-avatar">${escapeHtml(getInitials(prof.name))}</div>
        <div class="mydu-profile-info">
          <div class="mydu-profile-name">${escapeHtml(prof.name)}</div>
          <div class="mydu-profile-sub">${escapeHtml(prof.sub || "Astana IT University")}</div>
        </div>
        <span class="mydu-notif-pill ${sidebarNotifCount > 0 ? "" : "is-zero"}" title="Unread notifications">${sidebarNotifCount > 0 ? `${sidebarNotifCount}` : "0"}</span>
      </div>
      <div class="mydu-search-wrap">
        <span class="mydu-search-ico">${ICONS.search}</span>
        <input class="mydu-search" type="text" placeholder="Search services..." autocomplete="off" />
        <span class="mydu-kbd">Ctrl K</span>
      </div>
      <div class="mydu-nav">
        ${SIDEBAR_ITEMS.map(it => it.path
          ? `<a class="mydu-item" href="${escapeHtml(it.path)}" data-path="${escapeHtml(it.path)}"><span class="mydu-item-ico">${it.icon}</span><span>${escapeHtml(it.label)}</span></a>`
          : `<div class="mydu-item mydu-disabled" title="Only in the mobile app"><span class="mydu-item-ico">${it.icon}</span><span>${escapeHtml(it.label)}</span><span class="mydu-badge">app</span></div>`
        ).join("")}
      </div>
      <div class="mydu-bottom">
        <div class="mydu-quick-links">
          <a class="mydu-qbtn" href="https://learn.astanait.edu.kz/" target="_blank" rel="noopener noreferrer"><span>Learn</span>${ICONS.ext}</a>
          <a class="mydu-qbtn" href="https://outlook.office.com/" target="_blank" rel="noopener noreferrer"><span>Outlook</span>${ICONS.ext}</a>
        </div>
        <div class="mydu-footer-row">
          <span>v${escapeHtml(getExtVersion())}</span>
          <button class="mydu-logout-btn" type="button">${ICONS.logout}<span>Logout</span></button>
        </div>
      </div>`;
    document.body.appendChild(sb);

    sb.querySelector(".mydu-collapse-btn").addEventListener("click", () => {
      saveSettingPatch({ sidebarCollapsed: true });
      applyLayoutClasses(true);
    });

    sb.querySelector(".mydu-logout-btn").addEventListener("click", () => {
      window.dispatchEvent(new CustomEvent("mydu:logout"));
    });

    const input = sb.querySelector(".mydu-search");
    function filterSidebarItems() {
      const q = input.value.toLowerCase().trim();
      for (const el of sb.querySelectorAll(".mydu-item")) {
        el.style.display = !q || el.textContent.toLowerCase().includes(q) ? "" : "none";
      }
    }
    input.addEventListener("input", filterSidebarItems);
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        const firstVisible = [...sb.querySelectorAll("a.mydu-item")].find(a => a.style.display !== "none");
        if (firstVisible) {
          ev.preventDefault();
          firstVisible.click();
        }
      } else if (ev.key === "Escape") {
        input.value = "";
        filterSidebarItems();
        input.blur();
      }
    });

    highlightActive(sb);
  }

  function highlightActive(sb) {
    if (!sb) return;
    const cur = location.pathname;
    for (const a of sb.querySelectorAll("a.mydu-item")) {
      const p = a.getAttribute("data-path");
      a.classList.toggle("active", Boolean(p) && (cur === p || cur.startsWith(p + "/")));
    }
  }

  if (HOST_MYDU) {
    window.addEventListener("mydu:notification-count", (ev) => {
      const n = parseInt(ev && ev.detail, 10);
      sidebarNotifCount = isNaN(n) || n < 0 ? 0 : n;
      updateSidebarProfileAndNotif();
    });

    document.addEventListener("keydown", (ev) => {
      if (!settings.showSidebar) return;
      const isCtrlK = (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k";
      const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : "";
      const isEditable = tag === "input" || tag === "textarea" || tag === "select" || (ev.target && ev.target.isContentEditable);
      const isSlash = !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key === "/" && !isEditable;
      if (!isCtrlK && !isSlash) return;

      ev.preventDefault();
      if (settings.sidebarCollapsed) {
        saveSettingPatch({ sidebarCollapsed: false });
        applyLayoutClasses(true);
      }
      const input = document.querySelector("#myduSidebar .mydu-search");
      if (input) {
        input.focus();
        input.select();
      }
    });
  }

  /* ---------------- Weekly schedule table ---------------- */
  function getActiveRange() {
    if (settings.showAllLessons || settings.shiftPreset === "all") {
      return { start: 0, end: 24 * 60 - 1 };
    }
    const s = parseMinutes(settings.rangeStart);
    const e = parseMinutes(settings.rangeEnd);
    return {
      start: s != null ? s : 12 * 60,
      end: e != null ? e : 19 * 60 + 50,
    };
  }

  function visibleLesson(it) {
    if (!it) return false;
    const hasContent = Boolean(
      (it.subjectName && String(it.subjectName).trim()) ||
      (it.teacherName && String(it.teacherName).trim()) ||
      (it.classroom && String(it.classroom).trim()) ||
      (it.link && String(it.link).trim())
    );
    if (!hasContent) return false;
    if (!settings.showOnlineLessons && it.online && it.link && String(it.link).includes("learn.astanait.edu.kz")) {
      return false;
    }
    const span = parseTimeSpan(it.classTime && it.classTime.title);
    if (!span) return false;
    const range = getActiveRange();
    return span.start >= range.start && span.start <= range.end;
  }

  function readNativeScheduleMeta() {
    try {
      const raw = sessionStorage.getItem("mydu_native_schedule_meta");
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function getTermCandidates(now = new Date()) {
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    // Astana IT University trimester schedule:
    // T1: Sep-Nov (studyYear = y), T2: Dec-Feb (studyYear = y in Dec, y-1 in Jan-Feb), T3: Mar-May (studyYear = y-1)
    let defaults;
    if (m >= 9 && m <= 11) {
      defaults = [
        { studyYear: String(y), term: "1" },
        { studyYear: String(y), term: "2" },
      ];
    } else if (m === 12) {
      defaults = [
        { studyYear: String(y), term: "2" },
        { studyYear: String(y), term: "1" },
      ];
    } else if (m === 1 || m === 2) {
      defaults = [
        { studyYear: String(y - 1), term: "2" },
        { studyYear: String(y), term: "2" },
        { studyYear: String(y - 1), term: "3" },
      ];
    } else if (m >= 3 && m <= 5) {
      defaults = [
        { studyYear: String(y - 1), term: "3" },
        { studyYear: String(y), term: "3" },
        { studyYear: String(y - 1), term: "2" },
      ];
    } else if (m === 8) {
      defaults = [
        { studyYear: String(y), term: "1" },
        { studyYear: String(y - 1), term: "3" },
      ];
    } else {
      defaults = [
        { studyYear: String(y - 1), term: "3" },
        { studyYear: String(y), term: "3" },
      ];
    }

    const nativeMeta = readNativeScheduleMeta();
    if (!settings.studyYear && !settings.term && nativeMeta && nativeMeta.studyYear && nativeMeta.term) {
      defaults = [{ studyYear: String(nativeMeta.studyYear), term: String(nativeMeta.term) }, ...defaults];
    } else if (!settings.studyYear && !settings.term && nativeMeta && nativeMeta.term) {
      defaults = defaults.map(d => ({ studyYear: d.studyYear, term: String(nativeMeta.term) }));
    }

    if (settings.studyYear && settings.term) {
      return [{ studyYear: String(settings.studyYear), term: String(settings.term) }];
    }
    if (settings.studyYear) {
      return [{ studyYear: String(settings.studyYear), term: defaults[0].term }];
    }
    if (settings.term) {
      defaults = defaults.map(d => ({ studyYear: d.studyYear, term: String(settings.term) }));
    }

    const seen = new Set();
    return defaults.filter(d => {
      const k = d.studyYear + ":" + d.term;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function resolveDayIndex(weekDay) {
    if (!weekDay) return -1;
    const name = String(weekDay.name || "").trim().toLowerCase();
    const byName = DAY_NAMES.findIndex(d => name === d.toLowerCase() || name.startsWith(d.slice(0, 3).toLowerCase()));
    if (byName !== -1) return byName;

    const orderOrId = Number(weekDay.orderNumber || weekDay.id);
    if (Number.isInteger(orderOrId) && orderOrId >= 1 && orderOrId <= DAY_NAMES.length) {
      return orderOrId - 1;
    }
    return -1;
  }

  function getScheduleRoot() {
    return document.querySelector("#app main .flex.flex-col.min-h-svh") || document.querySelector("#app main");
  }

  let showNativeCards = false;

  function hideNativeScheduleCards(hide) {
    const root = getScheduleRoot();
    if (!root) return;
    const effectiveHide = hide && !showNativeCards;
    for (const el of root.children) {
      if (el.id !== "myduWeekTableWrap") {
        el.classList.toggle("mydu-native-hidden", effectiveHide);
      }
    }
  }

  let buildRunId = 0;
  let selectedWeek = null;      // null => use current week from backend
  let currentWeekNum = null;
  let lastRenderedSchedule = null;
  let lastUsedTermKey = null;

  async function fetchCurrentWeek(studyYear, term) {
    const cur = await fetch(
      `/api/edu-process/classSchedule/studentCurrentWeek?lang=en&studyYear=${encodeURIComponent(studyYear)}&term=${encodeURIComponent(term)}`,
      { credentials: "include" }
    );
    let weekNum = 0;
    if (cur.ok) {
      const txt = await cur.text();
      try {
        const j = JSON.parse(txt);
        if (typeof j === "number") {
          weekNum = j;
        } else if (j && typeof j === "object") {
          const raw = j.currentWeek ?? j.CurrentWeek ?? j.weekNumber ?? j.WeekNumber ??
            (j.data && (j.data.currentWeek ?? j.data.CurrentWeek ?? j.data.weekNumber ?? j.data.WeekNumber));
          weekNum = parseInt(raw, 10) || 0;
        }
      } catch (e) {
        weekNum = parseInt(String(txt).replace(/\D/g, ""), 10) || 0;
      }
    }
    if (!weekNum) {
      const nativeMeta = readNativeScheduleMeta();
      if (nativeMeta && nativeMeta.currentWeek &&
          (!nativeMeta.term || String(nativeMeta.term) === String(term))) {
        weekNum = parseInt(nativeMeta.currentWeek, 10) || 0;
      }
    }
    return weekNum;
  }

  async function fetchScheduleForTerm(studyYear, term, overrideWeek) {
    const curWeek = await fetchCurrentWeek(studyYear, term);
    const targetWeek = overrideWeek != null ? overrideWeek : curWeek;

    const res = await fetch("/api/edu-process/classSchedule/student/me/search?lang=en", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filters: [
          { id: "studyYear", value: studyYear },
          { id: "term", value: term },
          { id: "weekNumber", value: String(targetWeek) },
        ],
        start: 0,
        size: 100,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return { data, weekNum: targetWeek, curWeek };
  }

  function computeTodayHighlight(times, days, displayedWeek, curWeek) {
    if (curWeek && displayedWeek && Number(displayedWeek) !== Number(curWeek)) {
      return { nowTitle: null, nextTitle: null, statusText: "", isNow: false };
    }
    const now = new Date();
    const todayIdx = (now.getDay() + 6) % 7;
    if (todayIdx < 0 || todayIdx >= DAY_NAMES.length) {
      return { nowTitle: null, nextTitle: null, statusText: "", isNow: false };
    }
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todayRows = (days[todayIdx] && days[todayIdx].rows) || [];

    let nowSlot = null;
    let nextSlot = null;

    for (const t of times) {
      const cell = todayRows.filter(r => r.ct === t.title);
      if (cell.length === 0) continue;
      const span = parseTimeSpan(t.title);
      if (!span) continue;

      if (nowMin >= span.start && nowMin < span.end) {
        nowSlot = { title: t.title, leftMin: span.end - nowMin, subject: cell[0].subjectName || "Class" };
      } else if (span.start > nowMin && (!nextSlot || span.start < nextSlot.start)) {
        nextSlot = { title: t.title, start: span.start, inMin: span.start - nowMin, subject: cell[0].subjectName || "Class" };
      }
    }

    if (nowSlot) {
      return {
        nowTitle: nowSlot.title,
        nextTitle: nextSlot ? nextSlot.title : null,
        nowLeftMin: nowSlot.leftMin,
        nextInMin: nextSlot ? nextSlot.inMin : null,
        statusText: `Now: ${nowSlot.subject} (${formatDuration(nowSlot.leftMin)} left)`,
        isNow: true,
      };
    }
    if (nextSlot) {
      return {
        nowTitle: null,
        nextTitle: nextSlot.title,
        nowLeftMin: null,
        nextInMin: nextSlot.inMin,
        statusText: `Next: ${nextSlot.subject} in ${formatDuration(nextSlot.inMin)}`,
        isNow: false,
      };
    }
    return { nowTitle: null, nextTitle: null, statusText: "", isNow: false };
  }

  function icsEscape(str) {
    return String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/\r?\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  function toIcsUtc(date) {
    const pad = n => String(n).padStart(2, "0");
    return date.getUTCFullYear() +
      pad(date.getUTCMonth() + 1) +
      pad(date.getUTCDate()) + "T" +
      pad(date.getUTCHours()) +
      pad(date.getUTCMinutes()) +
      pad(date.getUTCSeconds()) + "Z";
  }

  function exportWeekToIcs(scheduleState) {
    if (!scheduleState) return;
    const { weekNum, curWeek, times, days } = scheduleState;
    const now = new Date();
    const mondayOffset = -((now.getDay() + 6) % 7);
    const weekDelta = (curWeek && weekNum) ? (Number(weekNum) - Number(curWeek)) * 7 : 0;
    const baseMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset + weekDelta);
    const dtStamp = toIcsUtc(now);

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//My DU Web Unlock//Schedule//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
    ];

    for (let dayIdx = 0; dayIdx < DAY_NAMES.length; dayIdx++) {
      const dayDate = new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + dayIdx);
      for (const t of times) {
        const span = parseTimeSpan(t.title);
        if (!span) continue;
        const rows = days[dayIdx].rows.filter(r => r.ct === t.title);
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const startDt = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), Math.floor(span.start / 60), span.start % 60, 0);
          const endDt = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate(), Math.floor(span.end / 60), span.end % 60, 0);
          const location = [row.classroom, row.building].filter(Boolean).join(" · ") || (row.online ? (row.platform || "Online") : "");
          const desc = [
            row.lessonType,
            row.teacherName,
            row.online && row.link ? row.link : "",
          ].filter(Boolean).join("\n");

          lines.push("BEGIN:VEVENT");
          lines.push(`UID:mydu-w${weekNum || 0}-d${dayIdx}-m${span.start}-${i}@astanait.local`);
          lines.push(`DTSTAMP:${dtStamp}`);
          lines.push(`DTSTART:${toIcsUtc(startDt)}`);
          lines.push(`DTEND:${toIcsUtc(endDt)}`);
          lines.push(`SUMMARY:${icsEscape(row.subjectName || "Class")}`);
          if (location) lines.push(`LOCATION:${icsEscape(location)}`);
          if (desc) lines.push(`DESCRIPTION:${icsEscape(desc)}`);
          lines.push("END:VEVENT");
        }
      }
    }

    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mydu-week-${weekNum || "current"}.ics`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  function classifyLesson(lessonType) {
    const t = String(lessonType || "").toLowerCase();
    if (/lect|лекц|дәріс/.test(t)) return { cls: "kind-lecture", label: "Lecture" };
    if (/lab|лаб/.test(t)) return { cls: "kind-lab", label: "Lab" };
    if (/pract|практ|семин|semin/.test(t)) return { cls: "kind-practice", label: "Practical" };
    return { cls: "", label: lessonType ? String(lessonType) : "" };
  }

  function formatTimeHeader(title) {
    const parts = String(title || "").split(/\s*[-–—]\s*/);
    if (parts.length >= 2) {
      return `<span class="mydu-time-start">${escapeHtml(parts[0])}</span><span class="mydu-time-end">${escapeHtml(parts[1])}</span>`;
    }
    return `<span class="mydu-time-start">${escapeHtml(title)}</span>`;
  }

  function renderScheduleFromState(scheduleState) {
    if (!scheduleState) return "";
    const { times, days, weekNum, curWeek } = scheduleState;
    const todayIdx = (new Date().getDay() + 6) % 7;
    const todayName = DAY_NAMES[todayIdx];
    const isCurrentWeek = !curWeek || !weekNum || Number(weekNum) === Number(curWeek);
    const hl = computeTodayHighlight(times, days, weekNum, curWeek);

    let html = `<div class="mydu-table-card"><div class="mydu-table-scroll"><table id="myduWeekTable"><thead><tr><th style="text-align:left">Time</th>`;
    html += DAY_NAMES.map(d => {
      const isToday = isCurrentWeek && d === todayName;
      return `<th class="${isToday ? "mydu-today" : ""}">${escapeHtml(d.slice(0, 3))}${isToday ? '<span class="mydu-today-dot" title="Today"></span>' : ""}</th>`;
    }).join("");
    html += `</tr></thead><tbody>`;

    if (times.length === 0) {
      const range = getActiveRange();
      const label = settings.showAllLessons || settings.shiftPreset === "all"
        ? "No classes found for this week"
        : `No classes in ${String(Math.floor(range.start / 60)).padStart(2, "0")}:${String(range.start % 60).padStart(2, "0")}–${String(Math.floor(range.end / 60)).padStart(2, "0")}:${String(range.end % 60).padStart(2, "0")}`;
      html += `<tr><td colspan="${DAY_NAMES.length + 1}" class="mydu-meta" style="padding:18px;text-align:center;">${escapeHtml(label)}</td></tr>`;
    } else {
      for (const t of times) {
        html += `<tr><th>${formatTimeHeader(t.title)}</th>`;
        for (let dayIdx = 0; dayIdx < DAY_NAMES.length; dayIdx++) {
          const dname = DAY_NAMES[dayIdx];
          const isToday = isCurrentWeek && dname === todayName;
          const cell = days[dayIdx].rows.filter(r => r.ct === t.title);
          const isNowCell = isToday && cell.length > 0 && hl.nowTitle === t.title;
          const isNextCell = isToday && cell.length > 0 && !isNowCell && hl.nextTitle === t.title;

          let cellHtml = "";
          if (cell.length > 0) {
            cellHtml += `<div class="mydu-cell-stack">`;
            if (isNowCell) {
              cellHtml += `<div class="mydu-slot-badge is-now">Now • ${escapeHtml(formatDuration(hl.nowLeftMin))} left</div>`;
            } else if (isNextCell) {
              cellHtml += `<div class="mydu-slot-badge is-next">In ${escapeHtml(formatDuration(hl.nextInMin))}</div>`;
            }

            for (const row of cell) {
              const kind = classifyLesson(row.lessonType);
              const locText = [row.classroom, row.building].filter(Boolean).join(" · ");
              const safeLink = row.online ? safeHttpUrl(row.link) : null;
              const topBadges = [
                kind.label ? `<span class="mydu-type-badge">${escapeHtml(kind.label)}</span>` : "",
                row.online ? `<span class="mydu-online">online</span>` : "",
              ].filter(Boolean).join("");

              cellHtml += `<div class="mydu-lesson ${kind.cls}">` +
                (topBadges ? `<div class="mydu-lesson-top">${topBadges}</div>` : "") +
                `<div class="mydu-subject">${escapeHtml(row.subjectName || "")}</div>` +
                (locText ? `<div class="mydu-meta-row"><span class="mydu-meta-ico">${ICONS.pin}</span><span>${escapeHtml(locText)}</span></div>` : "") +
                (row.teacherName ? `<div class="mydu-meta-row"><span class="mydu-meta-ico">${ICONS.user}</span><span>${escapeHtml(row.teacherName)}</span></div>` : "") +
                (safeLink ? `<a class="mydu-online-link" target="_blank" rel="noopener noreferrer" href="${escapeHtml(safeLink)}"><span>${escapeHtml(row.platform || "Join online")}</span>${ICONS.ext}</a>` : "") +
                `</div>`;
            }
            cellHtml += `</div>`;
          }

          const cls = [
            isToday ? "mydu-today" : "",
            isNowCell ? "mydu-now" : "",
            isNextCell ? "mydu-next" : "",
          ].filter(Boolean).join(" ");
          html += `<td class="${cls}">${cellHtml}</td>`;
        }
        html += `</tr>`;
      }
    }
    html += `</tbody></table></div></div>`;
    return { html, hl };
  }

  function refreshLiveTableOnly() {
    if (!HOST_MYDU || !location.pathname.startsWith("/schedule") || !lastRenderedSchedule) return;
    const wrap = document.getElementById("myduWeekTableWrap");
    if (!wrap || !wrap.isConnected) return;
    const rendered = renderScheduleFromState(lastRenderedSchedule);
    const card = wrap.querySelector(".mydu-table-card") || wrap.querySelector("#myduWeekTable");
    if (card) card.outerHTML = rendered.html;
    const chip = wrap.querySelector(".mydu-live-chip");
    if (chip) {
      if (rendered.hl.statusText) {
        chip.textContent = rendered.hl.statusText;
        chip.classList.toggle("is-now", rendered.hl.isNow);
        chip.style.display = "";
      } else {
        chip.style.display = "none";
      }
    }
  }

  async function buildWeekTable() {
    if (!HOST_MYDU || !location.pathname.startsWith("/schedule")) return;
    const myRunId = ++buildRunId;

    try {
      let result = null;
      let usedCandidate = null;
      for (const cand of getTermCandidates()) {
        const attempt = await fetchScheduleForTerm(cand.studyYear, cand.term, selectedWeek);
        if (myRunId !== buildRunId || !location.pathname.startsWith("/schedule")) return;
        if (!attempt) continue;
        result = attempt;
        usedCandidate = cand;
        if (Array.isArray(attempt.data && attempt.data.slots) && attempt.data.slots.length > 0) {
          break;
        }
      }
      if (!result) return;

      const { data, weekNum, curWeek } = result;
      if (usedCandidate) lastUsedTermKey = `${usedCandidate.studyYear}:${usedCandidate.term}:${curWeek || 0}`;
      if (curWeek) currentWeekNum = curWeek;
      const displayedWeek = Number(data.weekNumber || weekNum || curWeek || 1);

      const timesMap = new Map();
      const days = new Array(DAY_NAMES.length).fill(null).map(() => ({ rows: [] }));
      for (const slot of data.slots || []) {
        const dayIdx = resolveDayIndex(slot && slot.weekDay);
        if (dayIdx === -1) continue;
        for (const it of slot.items || []) {
          const t = (it && it.classTime) || {};
          if (!visibleLesson(it)) continue;
          timesMap.set(t.title, { shift: t.shiftNumber || 0, order: t.orderNumber || 0 });
          days[dayIdx].rows.push({ ...it, ct: t.title });
        }
      }

      const range = getActiveRange();
      const times = [...timesMap.entries()]
        .map(([title, o]) => ({ title, ...o }))
        .filter(x => {
          const span = parseTimeSpan(x.title);
          return span && span.start >= range.start && span.start <= range.end;
        })
        .sort((a, b) => (parseTimeSpan(a.title)?.start ?? 0) - (parseTimeSpan(b.title)?.start ?? 0));

      lastRenderedSchedule = { weekNum: displayedWeek, curWeek: currentWeekNum, times, days };
      const rendered = renderScheduleFromState(lastRenderedSchedule);

      let wrap = document.getElementById("myduWeekTableWrap");
      if (wrap && !wrap.isConnected) wrap = null;

      const isAllHours = settings.showAllLessons || settings.shiftPreset === "all";
      const toolbarHtml = `
        <div class="mydu-toolbar">
          <div class="mydu-toolbar-left">
            <h3>Week ${escapeHtml(displayedWeek)}</h3>
            <select class="mydu-btn" data-act="term" title="Trimester (${escapeHtml(usedCandidate ? `${usedCandidate.studyYear} · T${usedCandidate.term}` : "Auto")})">
              <option value="" ${!settings.term ? "selected" : ""}>Auto (T${escapeHtml(usedCandidate ? usedCandidate.term : "?")})</option>
              <option value="1" ${settings.term === "1" ? "selected" : ""}>T1</option>
              <option value="2" ${settings.term === "2" ? "selected" : ""}>T2</option>
              <option value="3" ${settings.term === "3" ? "selected" : ""}>T3</option>
            </select>
            <div class="mydu-btn-group">
              <button type="button" class="mydu-btn" data-act="prev" ${displayedWeek <= 1 ? "disabled" : ""}>← Prev</button>
              <button type="button" class="mydu-btn" data-act="curr" ${selectedWeek == null || displayedWeek === currentWeekNum ? "disabled" : ""}>Current</button>
              <button type="button" class="mydu-btn" data-act="next">Next →</button>
            </div>
            <span class="mydu-live-chip ${rendered.hl.isNow ? "is-now" : ""}" style="${rendered.hl.statusText ? "" : "display:none"}">${escapeHtml(rendered.hl.statusText)}</span>
          </div>
          <div class="mydu-toolbar-right">
            <label class="mydu-pill-toggle ${isAllHours ? "is-on" : ""}">
              <input type="checkbox" data-filter="all" ${isAllHours ? "checked" : ""} />
              <span>All hours</span>
            </label>
            <label class="mydu-pill-toggle ${settings.showOnlineLessons ? "is-on" : ""}">
              <input type="checkbox" data-filter="online" ${settings.showOnlineLessons ? "checked" : ""} />
              <span>Online</span>
            </label>
            <label class="mydu-pill-toggle ${showNativeCards ? "is-on" : ""}" title="Show original mobile cards underneath">
              <input type="checkbox" data-filter="native" ${showNativeCards ? "checked" : ""} />
              <span>Native</span>
            </label>
            <button type="button" class="mydu-btn" data-act="ics">${ICONS.download}<span>.ics</span></button>
          </div>
        </div>`;

      const legendHtml = `
        <div class="mydu-legend">
          <div class="mydu-legend-items">
            <span class="mydu-legend-item"><span class="mydu-legend-dot" style="background:#5b7cfa"></span>Lecture</span>
            <span class="mydu-legend-item"><span class="mydu-legend-dot" style="background:#2dd4bf"></span>Practical</span>
            <span class="mydu-legend-item"><span class="mydu-legend-dot" style="background:#a78bfa"></span>Lab</span>
          </div>
          <span>My DU Web Unlock</span>
        </div>`;

      if (!wrap) {
        wrap = document.createElement("div");
        wrap.id = "myduWeekTableWrap";
        wrap.innerHTML = toolbarHtml + rendered.html + legendHtml;
        bindToolbarEvents(wrap);

        for (let i = 0; i < 25; i++) {
          if (myRunId !== buildRunId || !location.pathname.startsWith("/schedule")) return;
          const root = getScheduleRoot();
          if (root) {
            if (!document.getElementById("myduWeekTableWrap")) {
              root.appendChild(wrap);
            }
            hideNativeScheduleCards(true);
            return;
          }
          await new Promise(r => setTimeout(r, 150));
        }
      } else {
        const tb = wrap.querySelector(".mydu-toolbar");
        if (tb) tb.outerHTML = toolbarHtml;
        const card = wrap.querySelector(".mydu-table-card") || wrap.querySelector("#myduWeekTable");
        if (card) card.outerHTML = rendered.html;
        bindToolbarEvents(wrap);
        hideNativeScheduleCards(true);
      }
    } catch (e) {
      console.warn("[MyDU-unlock] buildWeekTable failed:", e);
    }
  }

  function bindToolbarEvents(wrap) {
    const termSel = wrap.querySelector('[data-act="term"]');
    const prevBtn = wrap.querySelector('[data-act="prev"]');
    const currBtn = wrap.querySelector('[data-act="curr"]');
    const nextBtn = wrap.querySelector('[data-act="next"]');
    const icsBtn = wrap.querySelector('[data-act="ics"]');
    const allCb = wrap.querySelector('[data-filter="all"]');
    const onlineCb = wrap.querySelector('[data-filter="online"]');
    const nativeCb = wrap.querySelector('[data-filter="native"]');

    if (termSel) termSel.addEventListener("change", () => {
      selectedWeek = null;
      saveSettingPatch({ term: termSel.value });
      buildWeekTable();
    });
    if (prevBtn) prevBtn.addEventListener("click", () => {
      const base = lastRenderedSchedule ? lastRenderedSchedule.weekNum : (currentWeekNum || 1);
      selectedWeek = Math.max(1, Number(base) - 1);
      buildWeekTable();
    });
    if (currBtn) currBtn.addEventListener("click", () => {
      selectedWeek = null;
      buildWeekTable();
    });
    if (nextBtn) nextBtn.addEventListener("click", () => {
      const base = lastRenderedSchedule ? lastRenderedSchedule.weekNum : (currentWeekNum || 1);
      selectedWeek = Number(base) + 1;
      buildWeekTable();
    });
    if (icsBtn) icsBtn.addEventListener("click", () => exportWeekToIcs(lastRenderedSchedule));

    if (allCb) allCb.addEventListener("change", () => {
      const checked = allCb.checked;
      saveSettingPatch({
        showAllLessons: checked,
        ...(checked ? {} : settings.shiftPreset === "all" ? { shiftPreset: "afternoon", rangeStart: "12:00", rangeEnd: "19:50" } : {}),
      });
      buildWeekTable();
    });
    if (onlineCb) onlineCb.addEventListener("change", () => {
      saveSettingPatch({ showOnlineLessons: onlineCb.checked });
      buildWeekTable();
    });
    if (nativeCb) nativeCb.addEventListener("change", () => {
      showNativeCards = nativeCb.checked;
      if (nativeCb.parentElement) nativeCb.parentElement.classList.toggle("is-on", showNativeCards);
      hideNativeScheduleCards(true);
    });
  }

  /* ---------------- learn.astanait: online toggle, deadlines, past weeks ---------------- */
  const LEARN_WORDS = ["онлайн урок", "онлайн-урок", "online lesson", "онлайн сабақ"];
  const MONTH_MAP = {
    january: 0, jan: 0, "январь": 0, "января": 0, "янв": 0, "қаңтар": 0,
    february: 1, feb: 1, "февраль": 1, "февраля": 1, "фев": 1, "ақпан": 1,
    march: 2, mar: 2, "март": 2, "марта": 2, "мар": 2, "наурыз": 2,
    april: 3, apr: 3, "апрель": 3, "апреля": 3, "апр": 3, "сәуір": 3,
    may: 4, "май": 4, "мая": 4, "мамыр": 4,
    june: 5, jun: 5, "июнь": 5, "июня": 5, "июн": 5, "маусым": 5,
    july: 6, jul: 6, "июль": 6, "июля": 6, "июл": 6, "шілде": 6,
    august: 7, aug: 7, "август": 7, "августа": 7, "авг": 7, "тамыз": 7,
    september: 8, sep: 8, sept: 8, "сентябрь": 8, "сентября": 8, "сен": 8, "қыркүйек": 8,
    october: 9, oct: 9, "октябрь": 9, "октября": 9, "окт": 9, "қазан": 9,
    november: 10, nov: 10, "ноябрь": 10, "ноября": 10, "ноя": 10, "нояб": 10, "қараша": 10,
    december: 11, dec: 11, "декабрь": 11, "декабря": 11, "дек": 11, "желтоқсан": 11,
  };

  let learnRevealTemp = false;

  function inferYearForMonthDay(month, day, explicitYear, now) {
    if (explicitYear) return explicitYear;
    const y = now.getFullYear();
    const candidates = [new Date(y - 1, month, day), new Date(y, month, day), new Date(y + 1, month, day)];
    candidates.sort((a, b) => Math.abs(a - now) - Math.abs(b - now));
    return candidates[0].getFullYear();
  }

  function parseSingleDate(str, now) {
    if (!str) return null;
    const s = str.trim().toLowerCase();
    // DD.MM(.YYYY) or DD/MM(/YYYY)
    let m = s.match(/(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/);
    if (m) {
      const day = parseInt(m[1], 10);
      const mon = parseInt(m[2], 10) - 1;
      let yr = m[3] ? parseInt(m[3], 10) : null;
      if (yr && yr < 100) yr += 2000;
      if (mon >= 0 && mon <= 11 && day >= 1 && day <= 31) {
        return new Date(inferYearForMonthDay(mon, day, yr, now), mon, day, 23, 59, 59);
      }
    }
    // "22 November 2026" or "22 ноября"
    m = s.match(/(\d{1,2})\s+([a-zа-яёқғңүұһөі]+)\.?\,?\s*(\d{4})?/i);
    if (m) {
      const day = parseInt(m[1], 10);
      const mon = MONTH_MAP[m[2].toLowerCase()];
      const yr = m[3] ? parseInt(m[3], 10) : null;
      if (mon != null && day >= 1 && day <= 31) {
        return new Date(inferYearForMonthDay(mon, day, yr, now), mon, day, 23, 59, 59);
      }
    }
    return null;
  }

  function parseSectionEndDate(headingText, now) {
    const parts = String(headingText || "").split(/\s*[-–—]\s*/);
    if (parts.length < 2) return null;
    return parseSingleDate(parts[parts.length - 1], now);
  }

  function updateLearnTogglePill(hiddenCount) {
    if (!HOST_LEARN || !document.body) return;
    let pill = document.getElementById("myduLearnTogglePill");
    if (hiddenCount === 0 && !learnRevealTemp) {
      if (pill) pill.remove();
      return;
    }
    if (!pill) {
      pill = document.createElement("button");
      pill.id = "myduLearnTogglePill";
      pill.type = "button";
      pill.addEventListener("click", () => {
        learnRevealTemp = !learnRevealTemp;
        cleanLearn();
      });
      document.body.appendChild(pill);
    }
    pill.textContent = learnRevealTemp
      ? `Hide online (${hiddenCount})`
      : `Show hidden (${hiddenCount})`;
  }

  function highlightLearnDeadlines() {
    const now = new Date();
    const selectors = ".activity-dates, .event .date, [data-region='event-list-content'] .text-muted, .card-footer time";
    for (const box of document.querySelectorAll(selectors)) {
      if (box.dataset.myduDueChecked) continue;
      const txt = (box.textContent || "").trim();
      if (!txt) continue;
      // Look for Due / Срок / До / Closed
      const looksLikeDeadline = /(due|срок|до:|закрыт|мерзім)/i.test(txt) || box.tagName === "TIME";
      if (!looksLikeDeadline) continue;

      const parsed = parseSingleDate(txt, now) || (box.getAttribute("datetime") ? new Date(box.getAttribute("datetime")) : null);
      if (!parsed || isNaN(parsed.getTime())) continue;

      box.dataset.myduDueChecked = "1";
      const diffHours = (parsed.getTime() - now.getTime()) / (1000 * 60 * 60);
      if (diffHours < 0 && diffHours > -24 * 14) {
        const b = document.createElement("span");
        b.className = "mydu-due-badge is-over";
        b.textContent = "Overdue";
        box.appendChild(b);
      } else if (diffHours >= 0 && diffHours <= 48) {
        const b = document.createElement("span");
        b.className = "mydu-due-badge is-soon";
        b.textContent = diffHours < 24 ? "Due <24h" : "Due <48h";
        box.appendChild(b);
      }
    }
  }

  function collapsePastLearnWeeks() {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    for (const sec of document.querySelectorAll("li.section.main, .course-section")) {
      const titleEl = sec.querySelector(".sectionname, h3.sectionname, [data-for='section_title']");
      const bodyEl = sec.querySelector(".content ul.section, .course-section-header + .content, .section-item > .content > ul");
      if (!titleEl || !bodyEl) continue;

      if (!settings.collapsePastWeeksLearn) {
        if (sec.dataset.myduAutoCollapsed === "1") {
          bodyEl.style.display = "";
          delete sec.dataset.myduAutoCollapsed;
          const note = titleEl.querySelector(".mydu-week-collapsed-note");
          if (note) note.remove();
        }
        continue;
      }

      if (sec.id === "section-0" || sec.classList.contains("current") || sec.dataset.myduManual === "1") continue;
      const endDt = parseSectionEndDate(titleEl.textContent, now);
      if (!endDt || endDt.getTime() >= todayStart) continue;

      if (!sec.dataset.myduAutoCollapsed) {
        sec.dataset.myduAutoCollapsed = "1";
        bodyEl.style.display = "none";
        if (!titleEl.querySelector(".mydu-week-collapsed-note")) {
          const note = document.createElement("span");
          note.className = "mydu-week-collapsed-note";
          note.textContent = "past week · show";
          note.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            sec.dataset.myduManual = "1";
            const isHidden = bodyEl.style.display === "none";
            bodyEl.style.display = isHidden ? "" : "none";
            note.textContent = isHidden ? "hide week" : "past week · show";
          });
          titleEl.appendChild(note);
        }
      }
    }
  }

  function cleanLearn() {
    if (!HOST_LEARN) return;
    injectStylesOnce();

    const matchedEls = new Set();
    for (const label of document.querySelectorAll(".activityname, .instancename, .activity-name-area, .aalink")) {
      const txt = (label.textContent || "").toLowerCase();
      if (!LEARN_WORDS.some(w => txt.includes(w))) continue;
      const activity = label.closest("li.activity, .activity-item, .activity");
      if (activity && !activity.classList.contains("section")) {
        matchedEls.add(activity);
      }
    }

    for (const el of document.querySelectorAll("li:not(.section), tbody tr")) {
      if (el.tagName === "LI" && el.querySelector("li, .section, .activity")) continue;
      if (el.tagName === "TR" && el.querySelector("tr, table")) continue;
      const txt = (el.textContent || "").toLowerCase();
      if (LEARN_WORDS.some(w => txt.includes(w))) {
        matchedEls.add(el);
      }
    }

    const shouldHide = settings.hideLearnOnline && !learnRevealTemp;
    for (const el of matchedEls) {
      el.dataset.myduOnlineItem = "1";
      el.style.display = shouldHide ? "none" : "";
    }
    // Also restore previously hidden items if setting turned off
    if (!shouldHide) {
      for (const el of document.querySelectorAll("[data-mydu-online-item='1']")) {
        el.style.display = "";
      }
    }

    const totalOnline = document.querySelectorAll("[data-mydu-online-item='1']").length;
    updateLearnTogglePill(settings.hideLearnOnline ? totalOnline : 0);
    highlightLearnDeadlines();
    collapsePastLearnWeeks();
  }

  /* ---------------- Sync with chrome.storage.local ---------------- */
  function loadSettingsFromStorage() {
    try {
      if (!EXT_API || !EXT_API.storage || !EXT_API.storage.local) return;
      EXT_API.storage.local.get(DEFAULT_SETTINGS, (cfg) => {
        settings = Object.assign({}, DEFAULT_SETTINGS, cfg || {});
        writeFastPrefs(settings);
        applyLayoutClasses();
        if (HOST_MYDU && location.pathname.startsWith("/schedule")) {
          buildWeekTable();
        }
        if (HOST_LEARN) {
          cleanLearn();
        }
      });

      EXT_API.storage.onChanged.addListener((changes, area) => {
        if (area !== "local") return;
        const next = Object.assign({}, settings);
        let scheduleRelevant = false;
        let learnRelevant = false;
        for (const [k, v] of Object.entries(changes)) {
          next[k] = v.newValue;
          if (k === "term" || k === "studyYear") {
            selectedWeek = null;
          }
          if (["shiftPreset", "rangeStart", "rangeEnd", "showAllLessons", "showOnlineLessons", "studyYear", "term"].includes(k)) {
            scheduleRelevant = true;
          }
          if (["hideLearnOnline", "collapsePastWeeksLearn"].includes(k)) {
            learnRelevant = true;
          }
        }
        settings = next;
        writeFastPrefs(settings);
        applyLayoutClasses();
        if (HOST_MYDU && scheduleRelevant && location.pathname.startsWith("/schedule")) {
          buildWeekTable();
        }
        if (HOST_LEARN && learnRelevant) {
          cleanLearn();
        }
      });
    } catch (e) {}
  }

  /* ---------------- Mount & SPA navigation ---------------- */
  let lastPath = location.pathname;

  function onRouteCheck() {
    if (HOST_MYDU) {
      injectSidebar();
      if (location.pathname !== lastPath) {
        lastPath = location.pathname;
        setTimeout(buildWeekTable, 50);
      } else if (location.pathname.startsWith("/schedule")) {
        const wrap = document.getElementById("myduWeekTableWrap");
        if (wrap && wrap.isConnected) hideNativeScheduleCards(true);
      }
      highlightActive(document.getElementById("myduSidebar"));
    }
  }

  const hasStorage = Boolean(EXT_API && EXT_API.storage && EXT_API.storage.local);
  injectStylesOnce();
  injectSidebar();
  loadSettingsFromStorage();

  if (HOST_MYDU) {
    setTimeout(() => {
      if (document.documentElement) document.documentElement.classList.add("mydu-anim");
    }, 80);
    window.addEventListener("mydu:native-schedule-meta", (ev) => {
      const meta = ev && ev.detail;
      if (!meta || !location.pathname.startsWith("/schedule")) return;
      if (settings.studyYear || settings.term) return;
      if (meta.studyYear && meta.term) {
        const key = `${meta.studyYear}:${meta.term}:${meta.currentWeek || 0}`;
        if (key !== lastUsedTermKey) {
          buildWeekTable();
        }
      } else if (meta.currentWeek && selectedWeek == null && String(meta.currentWeek) !== String(currentWeekNum)) {
        buildWeekTable();
      }
    });

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        injectSidebar();
        if (!hasStorage) buildWeekTable();
      }, { once: true });
    } else if (!hasStorage) {
      buildWeekTable();
    }
    window.addEventListener("popstate", onRouteCheck);
    setInterval(onRouteCheck, 800);
    setInterval(refreshLiveTableOnly, 30000);
  }

  if (HOST_LEARN) {
    let learnTimer = null;
    const scheduleCleanLearn = () => {
      if (learnTimer) return;
      learnTimer = setTimeout(() => {
        learnTimer = null;
        cleanLearn();
      }, 120);
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", cleanLearn, { once: true });
    } else {
      cleanLearn();
    }

    const observer = new MutationObserver(scheduleCleanLearn);
    const startObserver = () => {
      const target = document.body || document.documentElement;
      if (target) observer.observe(target, { childList: true, subtree: true });
    };
    if (document.body) startObserver();
    else document.addEventListener("DOMContentLoaded", startObserver, { once: true });
  }
})();
