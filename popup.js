(function () {
  "use strict";

  const api = typeof browser !== "undefined" ? browser : chrome;

  const DEFAULTS = {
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

  const PRESETS = {
    morning: { rangeStart: "08:00", rangeEnd: "13:50" },
    afternoon: { rangeStart: "12:00", rangeEnd: "19:50" },
    all: { rangeStart: "00:00", rangeEnd: "23:59" },
  };

  const els = {
    shiftPreset: document.getElementById("shiftPreset"),
    customRangeRow: document.getElementById("customRangeRow"),
    rangeStart: document.getElementById("rangeStart"),
    rangeEnd: document.getElementById("rangeEnd"),
    studyYear: document.getElementById("studyYear"),
    term: document.getElementById("term"),
    showOnlineLessons: document.getElementById("showOnlineLessons"),
    autoRedirect: document.getElementById("autoRedirect"),
    showSidebar: document.getElementById("showSidebar"),
    hideLearnOnline: document.getElementById("hideLearnOnline"),
    collapsePastWeeksLearn: document.getElementById("collapsePastWeeksLearn"),
    resetBtn: document.getElementById("resetBtn"),
    saveStatus: document.getElementById("saveStatus"),
    versionLabel: document.getElementById("versionLabel"),
  };

  try {
    els.versionLabel.textContent = "v" + api.runtime.getManifest().version;
  } catch (e) {}

  let statusTimer = null;
  function flashSaved() {
    els.saveStatus.classList.add("show");
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => els.saveStatus.classList.remove("show"), 1100);
  }

  function syncCustomVisibility() {
    els.customRangeRow.classList.toggle("hidden", els.shiftPreset.value !== "custom");
  }

  function render(cfg) {
    els.shiftPreset.value = cfg.shiftPreset || "afternoon";
    els.rangeStart.value = cfg.rangeStart || "12:00";
    els.rangeEnd.value = cfg.rangeEnd || "19:50";
    els.studyYear.value = cfg.studyYear || "";
    els.term.value = cfg.term || "";
    els.showOnlineLessons.checked = Boolean(cfg.showOnlineLessons);
    els.autoRedirect.checked = Boolean(cfg.autoRedirect);
    els.showSidebar.checked = Boolean(cfg.showSidebar);
    els.hideLearnOnline.checked = Boolean(cfg.hideLearnOnline);
    els.collapsePastWeeksLearn.checked = Boolean(cfg.collapsePastWeeksLearn);
    syncCustomVisibility();
  }

  function savePatch(patch) {
    api.storage.local.set(patch, flashSaved);
  }

  api.storage.local.get(DEFAULTS, (cfg) => {
    render(Object.assign({}, DEFAULTS, cfg || {}));
  });

  els.shiftPreset.addEventListener("change", () => {
    const preset = els.shiftPreset.value;
    syncCustomVisibility();
    if (PRESETS[preset]) {
      els.rangeStart.value = PRESETS[preset].rangeStart;
      els.rangeEnd.value = PRESETS[preset].rangeEnd;
      savePatch({
        shiftPreset: preset,
        rangeStart: PRESETS[preset].rangeStart,
        rangeEnd: PRESETS[preset].rangeEnd,
        showAllLessons: preset === "all",
      });
    } else {
      savePatch({ shiftPreset: "custom", showAllLessons: false });
    }
  });

  els.rangeStart.addEventListener("change", () => {
    savePatch({ shiftPreset: "custom", rangeStart: els.rangeStart.value || "00:00", showAllLessons: false });
  });
  els.rangeEnd.addEventListener("change", () => {
    savePatch({ shiftPreset: "custom", rangeEnd: els.rangeEnd.value || "23:59", showAllLessons: false });
  });

  els.studyYear.addEventListener("input", () => {
    const clean = els.studyYear.value.replace(/\D/g, "").slice(0, 4);
    els.studyYear.value = clean;
    if (clean === "" || clean.length === 4) {
      savePatch({ studyYear: clean });
    }
  });

  els.term.addEventListener("change", () => savePatch({ term: els.term.value }));
  els.showOnlineLessons.addEventListener("change", () => savePatch({ showOnlineLessons: els.showOnlineLessons.checked }));
  els.autoRedirect.addEventListener("change", () => savePatch({ autoRedirect: els.autoRedirect.checked }));
  els.showSidebar.addEventListener("change", () => savePatch({ showSidebar: els.showSidebar.checked }));
  els.hideLearnOnline.addEventListener("change", () => savePatch({ hideLearnOnline: els.hideLearnOnline.checked }));
  els.collapsePastWeeksLearn.addEventListener("change", () => savePatch({ collapsePastWeeksLearn: els.collapsePastWeeksLearn.checked }));

  els.resetBtn.addEventListener("click", () => {
    render(DEFAULTS);
    savePatch(DEFAULTS);
  });
})();
