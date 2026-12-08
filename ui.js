/* My DU Web Unlock v1.1.6 — UI layer (isolated world, document_start)
 * 1) Redirect landing (/ and /mobile) on my-du to /schedule
 * 2) Persistent left sidebar navbar (desktop) with Search by services
 * 3) Weekly schedule table on /schedule (built from the backend API)
 * 4) learn.astanait: hide online-lesson entries from lists
 */
(function () {
  "use strict";

  const HOST_MYDU = location.hostname === "my-du.astanait.edu.kz";
  const HOST_LEARN = location.hostname === "learn.astanait.edu.kz";

  /* ---------------- 1) Landing redirect (only on my-du) ---------------- */
  if (HOST_MYDU && (location.pathname === "/" || location.pathname === "/mobile")) {
    location.replace("/schedule");
    return;
  }

  /* ---------------- Helpers ---------------- */
  function getExtVersion() {
    try {
      const api = typeof browser !== "undefined" ? browser : chrome;
      return api.runtime.getManifest().version || "1.1";
    } catch (e) {
      return "1.1";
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

  /* ---------------- Sidebar + weekly table ---------------- */
  const SIDEBAR_ITEMS = [
    { label: "Dormitory",            path: "/dormitory" },
    { label: "Academic calendar",    path: "/academic-calendar" },
    { label: "Class schedule",       path: "/schedule" },
    { label: "Documents for review", path: "/confirm-documents" },
    { label: "Applications",         path: "/student-applications" },
    { label: "Individual Study Plan", path: "/iup" },
    { label: "Peer Advisor",         path: null, note: "app only" },
    { label: "AI-Survey",            path: null, note: "app only" },
  ];

  const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const CSS = `
@media (max-width: 1023px) { #myduSidebar { display: none !important; } }
#myduSidebar {
  position: fixed; left: 0; top: 0; bottom: 0; width: 236px; z-index: 9500;
  background: rgba(18,20,24,.98); color: #e8eaee;
  display: flex; flex-direction: column; gap: 4px; padding: 14px 10px 12px;
  border-right: 1px solid rgba(255,255,255,.08);
  font-family: Roboto, Inter, system-ui, sans-serif;
}
#myduSidebar .mydu-brand { font-size: 15px; font-weight: 700; letter-spacing:.2px; padding: 2px 10px 10px; opacity:.95 }
#myduSidebar .mydu-search {
  width: 100%; box-sizing: border-box; background: rgba(255,255,255,.06);
  border: 1px solid rgba(255,255,255,.09); color: inherit; border-radius: 10px;
  padding: 8px 10px; font-size: 13px; outline: none; margin: 0 0 8px;
}
#myduSidebar .mydu-search::placeholder { color: rgba(232,234,238,.45) }
#myduSidebar a.mydu-item, #myduSidebar div.mydu-item {
  display: flex; align-items: center; gap: 10px;
  color: #cdd2da; text-decoration: none; font-size: 13.5px;
  padding: 9px 10px; border-radius: 10px; cursor: pointer; line-height: 1.2;
}
#myduSidebar a.mydu-item:hover, #myduSidebar div.mydu-item:hover { background: rgba(255,255,255,.07); color:#fff }
#myduSidebar a.mydu-item.active { background: rgba(80,120,255,.22); color: #fff; }
#myduSidebar .mydu-disabled { opacity: .38; cursor: default; }
#myduSidebar .mydu-footer { margin-top: auto; padding: 8px 10px; font-size: 11px; color: rgba(232,234,238,.35) }
#myduSidebar .mydu-badge { margin-left: auto; font-size: 10px; padding: 2px 6px; border-radius: 6px; background: rgba(255,255,255,.09); color: rgba(232,234,238,.6) }

@media (min-width: 1024px) {
  html.mydu-on > body > #app > [class*="AppShell-root"] { padding-left: 236px !important; }
  html.mydu-on [class*="bottomBar"], html.mydu-on .mydu-bottombar { display: none !important; }
}
.mydu-native-hidden { display: none !important; }

/* ---- weekly table ---- */
#myduWeekTableWrap { padding: 18px 16px 40px; font-family: Roboto, Inter, system-ui, sans-serif; }
#myduWeekTableWrap h3 { margin: 0 0 10px; font-size: 16px; display:flex; align-items:center; gap:12px }
#myduWeekTable { width: 100%; border-collapse: collapse; background: transparent; }
#myduWeekTable th, #myduWeekTable td {
  border: 1px solid var(--mantine-color-dark-4, rgba(125,125,125,.25));
  padding: 6px 8px; vertical-align: top; font-size: 12.5px;
  min-width: 150px;
}
#myduWeekTable thead th { text-align: center; font-weight: 700; position: sticky; top: 0; }
#myduWeekTable tbody th {
  text-align: left; font-weight: 700; white-space: nowrap; min-width: 86px;
  font-size: 12px;
}
#myduWeekTable td.mydu-today { background: rgba(90,120,255,.10) }
#myduWeekTable thead th.mydu-today { background: rgba(90,120,255,.18) }
#myduWeekTable .mydu-subject { font-weight: 700; }
#myduWeekTable .mydu-meta { color: var(--mantine-color-dimmed, #888); font-size: 11.5px; }
#myduWeekTable .mydu-online { display:inline-block; font-size: 10px; padding: 1px 5px; border-radius: 6px; background: rgba(0,170,120,.15); color: #0aa573; margin-left: 4px }
#myduWeekTable a.mydu-online-link { color: inherit; text-decoration: underline dotted }
`;

  function injectStylesOnce() {
    if (!HOST_MYDU) return;
    const root = document.documentElement;
    if (root) root.classList.add("mydu-on");
    if (document.getElementById("myduStyles")) return;
    const target = document.head || root;
    if (!target) return;
    const st = document.createElement("style");
    st.id = "myduStyles";
    st.textContent = CSS;
    target.appendChild(st);
  }

  function injectSidebar() {
    if (!HOST_MYDU) return;
    injectStylesOnce();
    if (!document.body || document.getElementById("myduSidebar")) return;

    const sb = document.createElement("div");
    sb.id = "myduSidebar";
    sb.innerHTML = `
      <div class="mydu-brand">➕ My DU</div>
      <input class="mydu-search" type="text" placeholder="Search by services" autocomplete="off" />
      ${SIDEBAR_ITEMS.map(it => it.path
        ? `<a class="mydu-item" href="${escapeHtml(it.path)}" data-path="${escapeHtml(it.path)}"><span>${escapeHtml(it.label)}</span></a>`
        : `<div class="mydu-item mydu-disabled" title="Only in the mobile app"><span>${escapeHtml(it.label)}</span><span class="mydu-badge">app</span></div>`
      ).join("")}
      <div class="mydu-footer">my-du-astanait-web/${escapeHtml(getExtVersion())}</div>`;
    document.body.appendChild(sb);

    const input = sb.querySelector(".mydu-search");
    input.addEventListener("input", () => {
      const q = input.value.toLowerCase().trim();
      for (const el of sb.querySelectorAll(".mydu-item")) {
        el.style.display = !q || el.textContent.toLowerCase().includes(q) ? "" : "none";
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

  /* ---------------- Weekly schedule table ---------------- */
  const RANGE_START = 12 * 60;       // 12:00
  const RANGE_END = 19 * 60 + 50;    // 19:50

  function startMinutes(title) {
    const m = String(title || "").match(/(\d{1,2}):(\d{2})/);
    if (!m) return null;
    const h = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    return h * 60 + mm;
  }

  // 1) урок "online", ведущий в learn.astanait -> фактически не идём: скрыть
  // 2) вне окна 12:00–19:50 -> убрать
  function visibleLesson(it) {
    if (it.online && it.link && String(it.link).includes("learn.astanait.edu.kz")) return false;
    const mm = startMinutes(it.classTime && it.classTime.title);
    if (mm == null) return false;
    return mm >= RANGE_START && mm <= RANGE_END;
  }

  function getTermCandidates(now = new Date()) {
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    if (m >= 8) {
      return [
        { studyYear: String(y), term: "1" },
        { studyYear: String(y - 1), term: "1" },
      ];
    }
    if (m <= 5) {
      return [
        { studyYear: String(y - 1), term: "2" },
        { studyYear: String(y), term: "2" },
      ];
    }
    return [
      { studyYear: String(y - 1), term: "3" },
      { studyYear: String(y - 1), term: "2" },
      { studyYear: String(y), term: "3" },
    ];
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

  function hideNativeScheduleCards(hide) {
    const root = getScheduleRoot();
    if (!root) return;
    for (const el of root.children) {
      if (el.id !== "myduWeekTableWrap") {
        el.classList.toggle("mydu-native-hidden", hide);
      }
    }
  }

  let buildRunId = 0;

  async function fetchScheduleForTerm(studyYear, term) {
    const cur = await fetch(
      `/api/edu-process/classSchedule/studentCurrentWeek?lang=en&studyYear=${encodeURIComponent(studyYear)}&term=${encodeURIComponent(term)}`,
      { credentials: "include" }
    );
    let weekNum = 0;
    if (cur.ok) {
      const txt = await cur.text();
      try { weekNum = JSON.parse(txt).CurrentWeek || 0; } catch (e) {
        weekNum = parseInt(String(txt).replace(/\D/g, ""), 10) || 0;
      }
    }

    const res = await fetch("/api/edu-process/classSchedule/student/me/search?lang=en", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filters: [
          { id: "studyYear", value: studyYear },
          { id: "term", value: term },
          { id: "weekNumber", value: String(weekNum) },
        ],
        start: 0,
        size: 100,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return { data, weekNum };
  }

  async function buildWeekTable() {
    if (!HOST_MYDU || !location.pathname.startsWith("/schedule")) return;
    const myRunId = ++buildRunId;

    try {
      let result = null;
      for (const cand of getTermCandidates()) {
        const attempt = await fetchScheduleForTerm(cand.studyYear, cand.term);
        if (myRunId !== buildRunId || !location.pathname.startsWith("/schedule")) return;
        if (!attempt) continue;
        result = attempt;
        if (Array.isArray(attempt.data && attempt.data.slots) && attempt.data.slots.length > 0) {
          break;
        }
      }
      if (!result) return;

      const { data, weekNum } = result;

      // собрать сетку: общий список таймслотов и пары для каждого дня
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

      const times = [...timesMap.entries()]
        .map(([title, o]) => ({ title, ...o }))
        .filter(x => {
          const mm = startMinutes(x.title);
          return mm != null && mm >= RANGE_START && mm <= RANGE_END;
        })
        .sort((a, b) => (startMinutes(a.title) ?? 0) - (startMinutes(b.title) ?? 0));

      const todayIdx = (new Date().getDay() + 6) % 7;
      const todayName = DAY_NAMES[todayIdx];

      let html = `<table id="myduWeekTable"><thead><tr><th style="text-align:left">Time</th>`;
      html += DAY_NAMES.map(d =>
        `<th class="${d === todayName ? "mydu-today" : ""}">${escapeHtml(d.slice(0, 3))}${d === todayName ? " •" : ""}</th>`
      ).join("");
      html += `</tr></thead><tbody>`;

      if (times.length === 0) {
        html += `<tr><td colspan="${DAY_NAMES.length + 1}" class="mydu-meta">No classes in 12:00–19:50</td></tr>`;
      } else {
        for (const t of times) {
          html += `<tr><th>${escapeHtml(t.title)}</th>`;
          for (let dayIdx = 0; dayIdx < DAY_NAMES.length; dayIdx++) {
            const dname = DAY_NAMES[dayIdx];
            const cell = days[dayIdx].rows.filter(r => r.ct === t.title);
            let cellHtml = "";
            for (const row of cell) {
              const metaParts = [
                row.lessonType,
                [row.classroom, row.building].filter(Boolean).join(" · "),
                row.teacherName,
              ].filter(Boolean).map(escapeHtml);
              const safeLink = row.online ? safeHttpUrl(row.link) : null;
              cellHtml += `<div class="mydu-subject">${escapeHtml(row.subjectName || "")}${row.online ? '<span class="mydu-online">online</span>' : ""}</div>` +
                `<div class="mydu-meta">${metaParts.join(" · ")}</div>` +
                (safeLink ? `<a class="mydu-online-link" target="_blank" rel="noopener noreferrer" href="${escapeHtml(safeLink)}">${escapeHtml(row.platform || "link")}</a>` : "");
            }
            html += `<td class="${cell.length && dname === todayName ? "mydu-today" : ""}">${cellHtml}</td>`;
          }
          html += `</tr>`;
        }
      }
      html += `</tbody></table>`;

      const weekTitle = `Week ${data.weekNumber || weekNum}`;
      let wrap = document.getElementById("myduWeekTableWrap");
      if (wrap && !wrap.isConnected) wrap = null;

      if (!wrap) {
        wrap = document.createElement("div");
        wrap.id = "myduWeekTableWrap";
        wrap.innerHTML = `<h3>${escapeHtml(weekTitle)}</h3>` +
          html + `<div class="mydu-meta" style="margin-top:8px;font-size:11px;color:var(--mantine-color-dimmed,#888)">built by extension</div>`;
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
        const t = wrap.querySelector("#myduWeekTable");
        if (t) t.outerHTML = html;
        const h3 = wrap.querySelector("h3");
        if (h3) h3.textContent = weekTitle;
        hideNativeScheduleCards(true);
      }
    } catch (e) {
      console.warn("[MyDU-unlock] buildWeekTable failed:", e);
    }
  }

  /* ---------------- learn.astanait: hide online lessons ---------------- */
  const LEARN_WORDS = ["онлайн урок", "онлайн-урок", "online lesson", "онлайн сабақ"];

  function cleanLearn() {
    if (!HOST_LEARN) return;

    // 1) Moodle activity titles -> hide only the activity card, never the whole .section
    for (const label of document.querySelectorAll(".activityname, .instancename, .activity-name-area, .aalink")) {
      const txt = (label.textContent || "").toLowerCase();
      if (!LEARN_WORDS.some(w => txt.includes(w))) continue;
      const activity = label.closest("li.activity, .activity-item, .activity");
      if (activity && !activity.classList.contains("section")) {
        activity.style.display = "none";
      }
    }

    // 2) Leaf list items (excluding .section) and leaf table rows
    for (const el of document.querySelectorAll("li:not(.section), tbody tr")) {
      if (el.style.display === "none") continue;
      if (el.tagName === "LI" && el.querySelector("li, .section, .activity")) continue;
      if (el.tagName === "TR" && el.querySelector("tr, table")) continue;
      const txt = (el.textContent || "").toLowerCase();
      if (LEARN_WORDS.some(w => txt.includes(w))) {
        el.style.display = "none";
      }
    }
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

  injectStylesOnce();
  injectSidebar();
  if (HOST_MYDU) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => {
        injectSidebar();
        buildWeekTable();
      }, { once: true });
    } else {
      buildWeekTable();
    }
    window.addEventListener("popstate", onRouteCheck);
    setInterval(onRouteCheck, 800);
  }

  if (HOST_LEARN) {
    let learnTimer = null;
    const scheduleCleanLearn = () => {
      if (learnTimer) return;
      learnTimer = setTimeout(() => {
        learnTimer = null;
        cleanLearn();
      }, 100);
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
