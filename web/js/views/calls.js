/* TokenView — View 5: Live Call Inspector + Single-Call Drawer */

import {
  esc,
  fmtTokens,
  fmtTokensExact,
  fmtCost,
  fmtPct,
  fmtInt,
  fmtSpeed,
  fmtLatency,
  fmtClock,
  fmtClockFull,
  colorForAgent,
  colorForModel,
  TYPE_META,
} from "../format.js";
import { getLang, t, projectDisplay } from "../i18n.js";

function kindOptions() {
  return [
    { id: "all", label: t("calls.kind.all") },
    { id: "turn", label: t("calls.kind.turn") },
    { id: "compaction", label: t("calls.kind.compaction") },
    { id: "memory", label: t("calls.kind.memory") },
    { id: "session", label: t("calls.kind.session") },
  ];
}

const PAGE_LIMIT = 100;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

let searchDebounceTimer = null;
let selectedCallId = null;
let selectedRowIdx = -1;
const expandedGroups = new Set();

function numVal(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function rowContext(r) {
  if (typeof r.context === "number") return r.context;
  return numVal(r.input) + numVal(r.cache_read) + numVal(r.cache_write);
}

function hitTone(rate) {
  const r = numVal(rate);
  if (r >= 0.75) return "var(--good, #16a34a)";
  if (r >= 0.4) return "var(--warn, #d97706)";
  return "var(--text-muted, #8e8e93)";
}

function csvCell(v) {
  const str = v == null ? "" : String(v);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadBlob(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportRowsCsv(rows, tz) {
  const headers = [
    "id",
    "time_ms",
    "time_formatted",
    "source",
    "agent",
    "provider",
    "session_id",
    "session",
    "project",
    "project_raw",
    "model",
    "model_label",
    "raw_model",
    "fingerprint",
    "is_variant",
    "kind",
    "input",
    "cache_read",
    "cache_write",
    "cache_write_1h",
    "output",
    "context",
    "tokens",
    "hit_rate",
    "cost",
    "duration_ms",
    "ttft_ms",
    "tps",
    "priced",
    "estimated",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    const line = [
      r.id,
      r.time,
      r.time ? fmtClockFull(r.time, tz) : "",
      r.source,
      r.agent,
      r.provider,
      r.session_id,
      r.session,
      r.project,
      r.project_raw,
      r.model,
      r.model_label,
      r.raw_model || r.model,
      r.fingerprint || r.raw_model || r.model,
      r.is_variant ? "true" : "false",
      r.kind,
      numVal(r.input),
      numVal(r.cache_read),
      numVal(r.cache_write),
      numVal(r.cache_write_1h),
      numVal(r.output),
      rowContext(r),
      numVal(r.tokens),
      numVal(r.hit_rate).toFixed(4),
      numVal(r.cost).toFixed(6),
      r.duration_ms ?? "",
      r.ttft_ms ?? "",
      r.tps ?? "",
      r.priced ? "true" : "false",
      r.estimated ? "true" : "false",
    ].map(csvCell);
    lines.push(line.join(","));
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  downloadBlob("\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8", `tokenview-calls-${stamp}.csv`);
}

function exportRowsJson(rows) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  downloadBlob(
    JSON.stringify(rows, null, 2),
    "application/json;charset=utf-8",
    `tokenview-calls-${stamp}.json`
  );
}

/* ----------------------------------------------------------- Date Utilities */

function shiftIsoDate(iso, deltaDays) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const p = (n) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

function weekdayShort(iso) {
  if (!ISO_DATE_RE.test(iso || "")) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return t(`calls.weekday.${dow}`);
}

function dateGroupKey(timeMs, tz) {
  if (!timeMs) return "";
  return fmtClockFull(timeMs, tz).slice(0, 10);
}

function dateGroupLabel(dateKey) {
  if (!ISO_DATE_RE.test(dateKey || "")) return dateKey || "—";
  return `${dateKey} · ${weekdayShort(dateKey)}`;
}

function formatDateSpan(fromIso, toIso) {
  if (!fromIso) return t("calls.dateAll");
  if (!toIso || fromIso === toIso) return fromIso;
  const sameYear = fromIso.slice(0, 4) === toIso.slice(0, 4);
  return sameYear ? `${fromIso} – ${toIso.slice(5)}` : `${fromIso} – ${toIso}`;
}

function resolveTodayIso(ctx) {
  if (ctx.todayIso && ISO_DATE_RE.test(ctx.todayIso)) return ctx.todayIso;
  const full = fmtClockFull(Date.now(), ctx.state.timezone);
  const cand = full ? full.slice(0, 10) : "";
  if (ISO_DATE_RE.test(cand)) return cand;
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function computeDateState(ctx) {
  const st = ctx.state;
  const tz = st.timezone;
  const today = resolveTodayIso(ctx);
  const totals = ctx.callsData?.totals || {};

  if (st.range === "today") {
    return {
      today,
      isSingleDay: true,
      singleDate: today,
      spanFrom: today,
      spanTo: today,
      anchorDate: today,
      canNext: false,
      primaryLabel: today,
      weekdayLabel: weekdayShort(today),
      pickerValue: today,
    };
  }

  if (st.range === "custom" && ISO_DATE_RE.test(st.customFrom || "")) {
    const f = st.customFrom;
    const tt = ISO_DATE_RE.test(st.customTo || "") ? st.customTo : f;
    if (f === tt) {
      return {
        today,
        isSingleDay: true,
        singleDate: f,
        spanFrom: f,
        spanTo: f,
        anchorDate: f,
        canNext: f < today,
        primaryLabel: f,
        weekdayLabel: weekdayShort(f),
        pickerValue: f,
      };
    }
    return {
      today,
      isSingleDay: false,
      singleDate: null,
      spanFrom: f,
      spanTo: tt,
      anchorDate: tt,
      canNext: tt < today,
      primaryLabel: formatDateSpan(f, tt),
      weekdayLabel: "",
      pickerValue: tt,
    };
  }

  if (st.range === "7d") {
    const f = shiftIsoDate(today, -6);
    return {
      today,
      isSingleDay: false,
      singleDate: null,
      spanFrom: f,
      spanTo: today,
      anchorDate: today,
      canNext: false,
      primaryLabel: formatDateSpan(f, today),
      weekdayLabel: "",
      pickerValue: today,
    };
  }

  if (st.range === "30d") {
    const f = shiftIsoDate(today, -29);
    return {
      today,
      isSingleDay: false,
      singleDate: null,
      spanFrom: f,
      spanTo: today,
      anchorDate: today,
      canNext: false,
      primaryLabel: formatDateSpan(f, today),
      weekdayLabel: "",
      pickerValue: today,
    };
  }

  if (st.range === "24h") {
    const f = shiftIsoDate(today, -1);
    return {
      today,
      isSingleDay: false,
      singleDate: null,
      spanFrom: f,
      spanTo: today,
      anchorDate: today,
      canNext: false,
      primaryLabel: formatDateSpan(f, today),
      weekdayLabel: "",
      pickerValue: today,
    };
  }

  // range === "all"
  const firstIso = totals.first ? dateGroupKey(totals.first, tz) : "";
  const lastIso = totals.last ? dateGroupKey(totals.last, tz) : "";
  const anchor = ISO_DATE_RE.test(lastIso) ? lastIso : today;
  return {
    today,
    isSingleDay: false,
    singleDate: null,
    spanFrom: firstIso || null,
    spanTo: lastIso || null,
    anchorDate: anchor,
    canNext: anchor < today,
    primaryLabel: firstIso && lastIso ? formatDateSpan(firstIso, lastIso) : t("calls.dateAll"),
    weekdayLabel: "",
    pickerValue: anchor,
  };
}

function buildQuickDays(dateState) {
  const { today, isSingleDay, singleDate, spanFrom, spanTo } = dateState;
  const yesterday = shiftIsoDate(today, -1);
  const weekAgo = shiftIsoDate(today, -6);
  const labelFor = (iso) => {
    if (iso === today) return t("calls.dateToday");
    if (iso === yesterday) return t("calls.dateYesterday");
    return iso.slice(5).replace("-", "/");
  };

  let days = [];
  let showJumpToday = false;

  if (isSingleDay && singleDate && singleDate < weekAgo) {
    // Sliding 5-day window centered around the selected historical day
    for (let d = -2; d <= 2; d++) {
      const iso = shiftIsoDate(singleDate, d);
      if (iso <= today) days.push(iso);
    }
    showJumpToday = !days.includes(today);
  } else if (!isSingleDay && spanTo && spanTo < shiftIsoDate(today, -2)) {
    // Historical custom multi-day range: show up to 6 days ending at spanTo
    const startBound = spanFrom && spanFrom <= spanTo ? spanFrom : shiftIsoDate(spanTo, -5);
    let cur = shiftIsoDate(spanTo, -5);
    if (cur < startBound) cur = startBound;
    while (cur <= spanTo) {
      days.push(cur);
      cur = shiftIsoDate(cur, 1);
    }
    showJumpToday = !days.includes(today);
  } else {
    // Default chronological last 7 days (older -> newer, matching ‹ and ›)
    for (let d = -6; d <= 0; d++) {
      days.push(shiftIsoDate(today, d));
    }
  }

  return {
    items: days.map((iso) => ({
      iso,
      label: labelFor(iso),
      active: isSingleDay && singleDate === iso,
    })),
    showJumpToday,
  };
}

/* ----------------------------------------------------------- Cell Renderers */

function groupKeyOf(r) {
  return `${r.source || ""}|${r.session_id || r.session || ""}`;
}

function renderSortTh(label, key, currentSort, currentDir, cls = "num") {
  const isSorted = currentSort === key;
  const arrow = isSorted ? (currentDir === "asc" ? "↑" : "↓") : "↑↓";
  const ariaSort = isSorted ? (currentDir === "asc" ? "ascending" : "descending") : "none";
  return `<th class="${cls} sortable ${isSorted ? "is-sorted" : ""}" data-sort-key="${esc(key)}" aria-sort="${ariaSort}" title="${esc(t("calls.sortPrefix", { label }))}">${esc(label)}<span class="sort-arrow" aria-hidden="true">${arrow}</span></th>`;
}

function renderRowTimeCell(timeMs, tz, curYear) {
  if (!timeMs) return `<td class="calls-time-cell mono">—</td>`;
  const full = fmtClockFull(timeMs, tz);
  const year = full.slice(0, 4);
  const datePart = year === curYear ? full.slice(5, 10) : full.slice(2, 10);
  const clockPart = full.slice(11, 19);
  return `<td class="calls-time-cell mono" title="${esc(full)}"><span class="calls-time-date">${esc(datePart)}</span> <span class="calls-time-clock">${esc(clockPart)}</span></td>`;
}

function variantShortTag(r) {
  if (!r.is_variant || !r.fingerprint) return "";
  const fp = String(r.fingerprint);
  const model = String(r.model || "");
  if (model && fp.toLowerCase().startsWith(model.toLowerCase() + "-")) {
    return fp.slice(model.length);
  }
  return fp;
}

function renderKindFlag(r) {
  if (r.kind === "compaction") {
    return `<span class="badge badge-accent calls-kind-badge" title="${esc(t("calls.flagCompactionTitle"))}">${esc(t("calls.flagCompaction"))}</span>`;
  }
  if (r.kind === "memory") {
    return `<span class="badge badge-muted calls-kind-badge" title="${esc(t("calls.flagMemoryTitle"))}">${esc(t("calls.flagMemory"))}</span>`;
  }
  if (r.kind === "session") {
    return `<span class="badge badge-muted calls-kind-badge" title="${esc(t("calls.flagSessionTitle"))}">${esc(t("calls.flagSession"))}</span>`;
  }
  return "";
}

function renderModelCell(r, extraCls = "calls-col-model") {
  const mLabel = r.model_label || r.model || "—";
  const modelColor = colorForModel(r.model || mLabel);
  const varTag = variantShortTag(r);
  const tipParts = [r.model || mLabel];
  if (r.raw_model && r.raw_model !== r.model) tipParts.push(`req: ${r.raw_model}`);
  if (r.fingerprint && r.fingerprint !== r.model) tipParts.push(`fp: ${r.fingerprint}`);
  const cls = `calls-model-cell${extraCls ? " " + extraCls : ""}`;
  return `
    <td class="${cls}" title="${esc(tipParts.join(" · "))}">
      <div class="calls-model-main">
        <span class="dot" style="background:${modelColor};"></span>
        <span class="calls-model-name">${esc(mLabel)}</span>
        ${varTag ? `<span class="calls-var-tag">${esc(varTag)}</span>` : ""}
      </div>
    </td>`;
}

function renderSpeedCell(r, extraCls = "calls-col-speed") {
  const cls = `num mono calls-speed-cell${extraCls ? " " + extraCls : ""}`;
  if (r.decode_tps == null && r.tps == null && r.duration_ms == null) {
    return `<td class="${cls}" style="color:var(--text-faint);">—</td>`;
  }
  const tipParts = [];
  if (r.decode_tps != null) tipParts.push(`${t("callDrawer.decodeSpeed")}: ${fmtSpeed(r.decode_tps)}`);
  if (r.tps != null) tipParts.push(`${t("callDrawer.e2eSpeed")}: ${fmtSpeed(r.tps)}`);
  if (r.ttft_ms != null) tipParts.push(`${t("callDrawer.ttft")}: ${fmtLatency(r.ttft_ms)}`);
  if (r.duration_ms != null) tipParts.push(`${t("callDrawer.duration")}: ${fmtLatency(r.duration_ms)}`);
  const speedVal = r.decode_tps ?? r.tps;
  const main = speedVal != null ? fmtSpeed(speedVal) : fmtLatency(r.duration_ms);
  return `<td class="${cls}" title="${esc(tipParts.join(" · "))}">${esc(main)}</td>`;
}

function tokenBreakdownTitle(r) {
  return `${TYPE_META.input.label}: ${fmtTokensExact(r.input)} · ${TYPE_META.cache_read.label}: ${fmtTokensExact(r.cache_read)} · ${TYPE_META.cache_write.label}: ${fmtTokensExact(r.cache_write)}${r.cache_write_1h ? t("calls.cacheWrite1hTooltip", { val: fmtTokensExact(r.cache_write_1h) }) : ""} · ${TYPE_META.output.label}: ${fmtTokensExact(r.output)}`;
}

function formatGroupTimeSpan(minMs, maxMs, tz, curYear) {
  if (!Number.isFinite(minMs) || !maxMs) return "—";
  const minFull = fmtClockFull(minMs, tz);
  const maxFull = fmtClockFull(maxMs, tz);
  const minDate = minFull.slice(0, 10);
  const maxDate = maxFull.slice(0, 10);
  const shortDate = (d) => (d.slice(0, 4) === curYear ? d.slice(5) : d.slice(2));
  if (minMs === maxMs) {
    return `${shortDate(maxDate)} ${maxFull.slice(11, 16)}`;
  }
  if (minDate === maxDate) {
    return `${shortDate(minDate)} ${minFull.slice(11, 16)}–${maxFull.slice(11, 16)}`;
  }
  return `${shortDate(minDate)} ${minFull.slice(11, 16)} – ${shortDate(maxDate)} ${maxFull.slice(11, 16)}`;
}

/* ----------------------------------------------------------- Main Renderer */

export function renderCalls(root, ctx) {
  if (!root) return;

  const ui = ctx.state.ui;
  const tz = ctx.state.timezone;
  const callsData = ctx.callsData;
  const isFetching = Boolean(ctx.callsLoading);
  const sortKey = ui.callsSort || "time";
  const sortDir = ui.callsDir === "asc" ? "asc" : "desc";
  const kindVal = ui.callsKind || "all";
  const queryVal = ui.callsQuery || "";
  const unpricedOnly = Boolean(ui.callsUnpriced);
  const page = Math.max(0, Number(ui.callsPage) || 0);
  const density = ui.callsDensity === "full" ? "full" : "simple";
  const isFull = density === "full";
  const viewMode = ui.callsView === "grouped" ? "grouped" : "flat";
  const isGrouped = viewMode === "grouped";

  const lang = getLang();
  let shell = root.querySelector('[data-calls-shell="1"]');
  const wasFocusedSearch =
    shell && document.activeElement && document.activeElement.dataset.role === "calls-search";

  if (!shell || shell.dataset.lang !== lang) {
    root.innerHTML = `
      <div class="view-stack" data-calls-shell="1" data-lang="${esc(lang)}">
        <div class="panel">
          <div class="calls-datebar" data-role="calls-datebar"></div>
          <div class="calls-toolbar">
            <input type="search" class="search-input calls-search" data-role="calls-search" placeholder="${esc(t("calls.searchPlaceholder"))}" aria-label="${esc(t("calls.searchPlaceholder"))}" autocomplete="off" />
            <select class="select-input" data-role="calls-kind" aria-label="${esc(t("calls.kindAria"))}">
              ${kindOptions().map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join("")}
            </select>
            <button type="button" class="chip" data-role="calls-unpriced" aria-pressed="false">${esc(t("calls.unpricedOnly"))}</button>
            <span class="calls-toolbar-spacer"></span>
            <button type="button" class="btn btn-ghost btn-sm" data-role="calls-groups-toggle-all" hidden></button>
            <button type="button" class="chip" data-role="calls-density-toggle" aria-pressed="false" title="${esc(t("calls.densityToggleTitle"))}">${esc(t("calls.densityToggle"))}</button>
            <div class="segmented sm" data-role="calls-view" role="group" aria-label="${esc(t("calls.viewAria"))}">
              <button type="button" data-viewmode="flat">${esc(t("calls.viewFlat"))}</button>
              <button type="button" data-viewmode="grouped">${esc(t("calls.viewGrouped"))}</button>
            </div>
            <div class="calls-export-wrap">
              <button type="button" class="btn btn-ghost btn-sm" data-role="export-toggle" aria-haspopup="menu" aria-expanded="false">${esc(t("calls.exportBtn"))} ▾</button>
              <div class="calls-export-menu" data-role="export-menu" role="menu" hidden>
                <button type="button" role="menuitem" data-role="export-csv"></button>
                <button type="button" role="menuitem" data-role="export-json"></button>
              </div>
            </div>
          </div>
          <div class="panel-body calls-table-host" data-role="calls-table-host" style="padding:0;"></div>
          <div class="panel-head" data-role="calls-pager" style="border-top:1px solid var(--border-subtle);"></div>
        </div>
      </div>
    `;
    shell = root.querySelector('[data-calls-shell="1"]');
  }

  const rows = Array.isArray(callsData?.rows) ? callsData.rows : [];
  const total = numVal(callsData?.total);
  const offset = numVal(callsData?.offset);
  const limit = numVal(callsData?.limit) || PAGE_LIMIT;
  const totals = callsData?.totals || {};

  const dateState = computeDateState(ctx);
  const curYear = dateState.today.slice(0, 4);

  // 1. Render Date Navigator Bar (prominent date display + 1-click switcher + quiet stats)
  const dateBarHost = shell.querySelector('[data-role="calls-datebar"]');
  if (dateBarHost) {
    const quick = buildQuickDays(dateState);
    const bucketByDay = new Map();
    if (ctx.data?.unit === "day" && Array.isArray(ctx.data?.buckets)) {
      for (const b of ctx.data.buckets) {
        if (b && b.key) bucketByDay.set(b.key, b);
      }
    }

    const pillsHtml = quick.items
      .map((item) => {
        const b = bucketByDay.get(item.iso);
        const bInfo = b ? ` · ${t("calls.statCalls", { n: fmtInt(b.calls) })} · ${fmtCost(b.cost)}` : "";
        const title = `${item.iso} (${weekdayShort(item.iso)})${bInfo}`;
        return `<button type="button" class="calls-day-pill${item.active ? " is-active" : ""}" data-select-day="${esc(item.iso)}" aria-pressed="${String(item.active)}" title="${esc(title)}">${esc(item.label)}</button>`;
      })
      .join("");

    const jumpTodayHtml = quick.showJumpToday
      ? `<span class="calls-day-sep" aria-hidden="true"></span><button type="button" class="calls-day-pill is-jump-today" data-select-day="${esc(dateState.today)}" title="${esc(dateState.today)}">${esc(t("calls.dateToday"))}</button>`
      : "";

    const statsHtml = callsData
      ? `
        <div class="calls-datebar-stats mono" aria-live="polite">
          <span class="calls-stat" title="${esc(t("calls.statCallsTitle"))}"><strong>${esc(fmtInt(total))}</strong> ${esc(lang === "en" ? "calls" : "条")}</span>
          <span class="calls-stat" title="${esc(t("calls.statTokensTitle"))}"><strong>${esc(fmtTokens(totals.tokens))}</strong></span>
          <span class="calls-stat" title="${esc(t("calls.statCostTitle"))}"><strong>${esc(fmtCost(totals.cost))}</strong></span>
          <span class="calls-stat" title="${esc(t("calls.statHitTitle"))}" style="color:${hitTone(totals.hit_rate)};font-weight:550;">${esc(fmtPct(totals.hit_rate))}</span>
        </div>`
      : `<div class="calls-datebar-stats">${esc(t("calls.summaryLoading"))}</div>`;

    dateBarHost.innerHTML = `
      <div class="calls-datebar-left">
        <div class="calls-day-stepper">
          <button type="button" class="calls-day-step" data-step-day="-1" title="${esc(t("calls.datePrev"))}" aria-label="${esc(t("calls.datePrev"))}">
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M10 3.5L5.5 8l4.5 4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
          <label class="calls-date-trigger" title="${esc(t("calls.datePick"))}">
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
              <rect x="2.2" y="3.2" width="11.6" height="10.6" rx="2.2" stroke="currentColor" stroke-width="1.35" />
              <path d="M2.2 6.6h11.6M5.4 1.8v2.4M10.6 1.8v2.4" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
            </svg>
            <span class="mono">${esc(dateState.primaryLabel)}</span>
            ${dateState.weekdayLabel ? `<span class="calls-date-weekday">${esc(dateState.weekdayLabel)}</span>` : ""}
            <input type="date" class="calls-date-native" data-role="calls-date-input" value="${esc(dateState.pickerValue)}" max="${esc(dateState.today)}" aria-label="${esc(t("calls.datePick"))}" />
          </label>
          <button type="button" class="calls-day-step" data-step-day="1" title="${esc(t("calls.dateNext"))}" aria-label="${esc(t("calls.dateNext"))}"${dateState.canNext ? "" : " disabled"}>
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
        </div>
        <div class="calls-day-strip" role="group" aria-label="${esc(t("calls.dateStripAria"))}">
          ${pillsHtml}${jumpTodayHtml}
        </div>
      </div>
      ${statsHtml}
    `;
  }

  // 2. Sync Toolbar Controls
  const searchInput = shell.querySelector('[data-role="calls-search"]');
  if (searchInput && !wasFocusedSearch && searchInput.value !== queryVal) {
    searchInput.value = queryVal;
  }

  const kindSelect = shell.querySelector('[data-role="calls-kind"]');
  if (kindSelect && kindSelect.value !== kindVal) {
    kindSelect.value = kindVal;
  }

  const unpricedBtn = shell.querySelector('[data-role="calls-unpriced"]');
  if (unpricedBtn) {
    unpricedBtn.classList.toggle("active", unpricedOnly);
    unpricedBtn.setAttribute("aria-pressed", String(unpricedOnly));
  }

  const densityToggle = shell.querySelector('[data-role="calls-density-toggle"]');
  if (densityToggle) {
    densityToggle.hidden = isGrouped;
    densityToggle.classList.toggle("active", isFull);
    densityToggle.setAttribute("aria-pressed", String(isFull));
  }

  const groupKeys = isGrouped ? [...new Set(rows.map(groupKeyOf))] : [];
  const anyExpanded = groupKeys.some((k) => expandedGroups.has(k));
  const groupsToggleAllBtn = shell.querySelector('[data-role="calls-groups-toggle-all"]');
  if (groupsToggleAllBtn) {
    groupsToggleAllBtn.hidden = !(isGrouped && rows.length > 0);
    groupsToggleAllBtn.textContent = t(anyExpanded ? "calls.groupCollapseAll" : "calls.groupExpandAll");
  }

  shell.querySelectorAll('[data-role="calls-view"] button').forEach((btn) => {
    const active = btn.dataset.viewmode === viewMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  // 3. Render Table / Session Groups
  const tableHost = shell.querySelector('[data-role="calls-table-host"]');
  if (tableHost) {
    tableHost.classList.toggle("is-fetching", isFetching && Boolean(callsData));

    if (!callsData) {
      tableHost.innerHTML = `<div class="empty-state">${esc(t("calls.loading"))}</div>`;
    } else if (!rows.length) {
      tableHost.innerHTML = `
        <div class="empty-state">
          <div style="font-size:14px;font-weight:600;margin-bottom:4px;color:var(--text-primary);">${esc(t("calls.emptyTitle"))}</div>
          <div style="font-size:12px;">${esc(t("calls.emptySub"))}</div>
        </div>
      `;
    } else if (isGrouped) {
      const groups = new Map();
      rows.forEach((r, idx) => {
        const k = groupKeyOf(r);
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push({ r, idx });
      });

      const groupEntries = [...groups.entries()].map(([gk, items]) => {
        const chronological = [...items].sort((a, b) => numVal(a.r.time) - numVal(b.r.time));
        let tokens = 0;
        let cost = 0;
        let unpriced = 0;
        let inp = 0;
        let cr = 0;
        let cw = 0;
        let min = Infinity;
        let max = 0;
        const modelCounts = new Map();
        for (const { r } of items) {
          tokens += numVal(r.tokens) || rowContext(r) + numVal(r.output);
          if (r.priced === false) unpriced += 1;
          else cost += numVal(r.cost);
          inp += numVal(r.input);
          cr += numVal(r.cache_read);
          cw += numVal(r.cache_write);
          const m = r.model_label || r.model || "—";
          modelCounts.set(m, (modelCounts.get(m) || 0) + 1);
          if (r.time) {
            min = Math.min(min, r.time);
            max = Math.max(max, r.time);
          }
        }
        const promptSum = inp + cr + cw;
        const hit = promptSum > 0 ? cr / promptSum : 0;
        const topModel = [...modelCounts.entries()].sort((a, b) => b[1] - a[1])[0];
        const dateKey = max ? dateGroupKey(max, tz) : "";
        return {
          gk,
          items,
          chronological,
          tokens,
          cost,
          unpriced,
          hit,
          modelCounts,
          topModel,
          min,
          max,
          dateKey,
        };
      });

      const distinctGroupDates = new Set(groupEntries.map((g) => g.dateKey).filter(Boolean));
      const showDateHeadings = sortKey === "time" && (!dateState.isSingleDay || distinctGroupDates.size > 1);
      const dateSessionCounts = new Map();
      if (showDateHeadings) {
        for (const g of groupEntries) {
          dateSessionCounts.set(g.dateKey, (dateSessionCounts.get(g.dateKey) || 0) + 1);
        }
      }

      let lastDateKey = null;
      const groupsHtml = groupEntries
        .map((g) => {
          const { gk, items, chronological, tokens, cost, unpriced, hit, modelCounts, topModel, min, max, dateKey } = g;
          const first = chronological[0].r;
          const agentColor = colorForAgent(first.agent || first.source || "");
          const isExpanded = expandedGroups.has(gk);
          const rangeText = formatGroupTimeSpan(min, max, tz, curYear);

          const turnsHtml = chronological
            .map(({ r, idx }, turnPos) => {
              const totalTok = numVal(r.tokens) || rowContext(r) + numVal(r.output);
              const isSelected = Boolean(selectedCallId && r.id && r.id === selectedCallId);
              if (isSelected) selectedRowIdx = idx;
              const costCell =
                r.priced === false
                  ? `<td class="num"><span class="badge badge-warn">${esc(t("callDrawer.badgeUnpriced"))}</span></td>`
                  : `<td class="num mono calls-cost">${fmtCost(r.cost)}</td>`;
              return `
                <tr class="clickable-row${isSelected ? " is-selected" : ""}" data-row-idx="${idx}" tabindex="-1">
                  <td class="calls-turn-no mono">#${fmtInt(turnPos + 1)}</td>
                  ${renderRowTimeCell(r.time, tz, curYear)}
                  ${renderModelCell(r)}
                  <td class="num mono" title="${esc(tokenBreakdownTitle(r))}">${fmtTokens(totalTok)}</td>
                  <td class="num calls-col-hit"><span class="mono calls-hit-num" style="color:${hitTone(r.hit_rate)};">${fmtPct(r.hit_rate)}</span></td>
                  ${renderSpeedCell(r)}
                  ${costCell}
                  <td><span class="calls-chev" aria-hidden="true">›</span></td>
                </tr>`;
            })
            .join("");

          const costText =
            unpriced === items.length
              ? `<span class="badge badge-warn">${esc(t("callDrawer.badgeUnpriced"))}</span>`
              : fmtCost(cost);

          let datePrefix = "";
          if (showDateHeadings && dateKey !== lastDateKey) {
            lastDateKey = dateKey;
            datePrefix = `<div class="calls-date-heading"><span>${esc(dateGroupLabel(dateKey))}</span><span class="calls-date-divider-count">${esc(t("calls.groupSessionsCount", { n: fmtInt(dateSessionCounts.get(dateKey) || 0) }))}</span></div>`;
          }

          return `${datePrefix}
            <section class="calls-group-card${isExpanded ? "" : " is-collapsed"}" data-group-card="${esc(gk)}">
              <button type="button" class="calls-group-head" data-group-toggle="${esc(gk)}" aria-expanded="${String(isExpanded)}">
                <span class="calls-group-chev" aria-hidden="true">›</span>
                <span class="calls-group-main">
                  <span class="row-title" title="${esc(first.session || first.session_id || "")}">${esc(first.session || first.session_id || "—")}</span>
                  <span class="calls-session-sub" title="${esc(first.project_raw || first.project || "")}"><span class="dot" style="background:${agentColor};"></span><span>${esc(first.agent || first.source || "—")} · ${esc(projectDisplay(first.project, first.project_raw))}</span></span>
                </span>
                <span class="calls-group-model">
                  <span class="dot" style="background:${colorForModel(first.model || "")};margin-right:6px;"></span>${esc(topModel ? topModel[0] : "—")}${modelCounts.size > 1 ? ` <span class="mono">${esc(t("calls.groupModelMore", { n: fmtInt(modelCounts.size - 1) }))}</span>` : ""}
                  <span class="row-sub mono">${esc(rangeText)}</span>
                </span>
                <span class="calls-group-nums">
                  <span class="calls-group-primary mono">${fmtTokens(tokens)} · ${costText}</span>
                  <span class="calls-group-sub"><span style="color:${hitTone(hit)};">${fmtPct(hit)}</span> · ${esc(t("calls.groupTurns", { n: fmtInt(items.length) }))}${unpriced > 0 && unpriced < items.length ? ` · ${esc(t("calls.groupUnpriced", { n: fmtInt(unpriced) }))}` : ""}</span>
                </span>
              </button>
              <div class="calls-group-body"${isExpanded ? "" : " hidden"}>
                <div class="calls-turn-table table-wrap">
                  <table class="data-table">
                    <thead><tr>
                      <th aria-label="${esc(t("calls.groupTurnNo"))}">#</th>
                      <th>${esc(t("calls.thTime"))}</th>
                      <th class="calls-col-model">${esc(t("calls.thModel"))}</th>
                      <th class="num">${esc(t("calls.thTokens"))}</th>
                      <th class="num calls-col-hit">${esc(t("calls.thHit"))}</th>
                      <th class="num calls-col-speed">${esc(t("calls.thSpeed"))}</th>
                      <th class="num">${esc(t("calls.thCost"))}</th>
                      <th aria-hidden="true"></th>
                    </tr></thead>
                    <tbody>${turnsHtml}</tbody>
                  </table>
                </div>
              </div>
            </section>`;
        })
        .join("");

      tableHost.innerHTML = `<div class="calls-groups">${groupsHtml}</div>`;
    } else {
      // Flat Clean Call Ledger (default)
      const distinctRowDates = new Set(rows.map((r) => dateGroupKey(r.time, tz)).filter(Boolean));
      const showDateDividers = sortKey === "time" && (!dateState.isSingleDay || distinctRowDates.size > 1);
      const groupCounts = new Map();
      if (showDateDividers) {
        for (const r of rows) {
          const k = dateGroupKey(r.time, tz);
          groupCounts.set(k, (groupCounts.get(k) || 0) + 1);
        }
      }

      const colSpan = isFull ? 12 : 8;
      let lastGroupKey = null;
      const rowsHtml = rows
        .map((r, idx) => {
          const ctxSize = rowContext(r);
          const agentColor = colorForAgent(r.agent || r.source || "");
          const totalTok = numVal(r.tokens) || ctxSize + numVal(r.output);
          const isSelected = Boolean(selectedCallId && r.id && r.id === selectedCallId);
          if (isSelected) selectedRowIdx = idx;

          const sessionCell = `
            <td class="calls-session-cell">
              <div class="row-title" title="${esc(r.session || r.session_id || "")}">${esc(r.session || r.session_id || "—")}${renderKindFlag(r)}</div>
              <div class="calls-session-sub" title="${esc(r.project_raw || r.project || "")}"><span class="dot" style="background:${agentColor};"></span><span>${esc(r.agent || r.source || "—")} · ${esc(projectDisplay(r.project, r.project_raw))}</span></div>
            </td>`;

          const costCell =
            r.priced === false
              ? `<td class="num"><span class="badge badge-warn">${esc(t("callDrawer.badgeUnpriced"))}</span></td>`
              : `<td class="num mono calls-cost">${fmtCost(r.cost)}</td>`;

          const numericCells = isFull
            ? `
              <td class="num mono" title="${esc(fmtTokensExact(r.input))}">${fmtTokens(r.input)}</td>
              <td class="num mono" title="${esc(fmtTokensExact(r.cache_read))}">${fmtTokens(r.cache_read)}</td>
              <td class="num mono" title="${esc(fmtTokensExact(r.cache_write))}${r.cache_write_1h ? esc(t("calls.cacheWrite1hTooltip", { val: fmtTokensExact(r.cache_write_1h) })) : ""}">${fmtTokens(r.cache_write)}</td>
              <td class="num mono" title="${esc(fmtTokensExact(r.output))}">${fmtTokens(r.output)}</td>
              ${renderSpeedCell(r, "")}
              <td class="num mono" title="${esc(fmtTokensExact(ctxSize))}">${fmtTokens(ctxSize)}</td>
              <td class="num calls-col-hit"><span class="mono calls-hit-num" style="color:${hitTone(r.hit_rate)};">${fmtPct(r.hit_rate)}</span></td>`
            : `
              <td class="num mono" title="${esc(tokenBreakdownTitle(r))}">${fmtTokens(totalTok)}</td>
              <td class="num calls-col-hit"><span class="mono calls-hit-num" style="color:${hitTone(r.hit_rate)};">${fmtPct(r.hit_rate)}</span></td>
              ${renderSpeedCell(r)}`;

          let prefix = "";
          if (showDateDividers) {
            const gk = dateGroupKey(r.time, tz);
            if (gk !== lastGroupKey) {
              lastGroupKey = gk;
              prefix = `<tr class="calls-date-divider"><td colspan="${colSpan}">${esc(dateGroupLabel(gk))}<span class="calls-date-divider-count">${esc(t("calls.groupCount", { n: fmtInt(groupCounts.get(gk) || 0) }))}</span></td></tr>`;
            }
          }

          return `${prefix}
            <tr class="clickable-row${isSelected ? " is-selected" : ""}" data-row-idx="${idx}" tabindex="-1">
              ${renderRowTimeCell(r.time, tz, curYear)}
              ${sessionCell}
              ${renderModelCell(r, isFull ? "" : "calls-col-model")}
              ${numericCells}
              ${costCell}
              <td><span class="calls-chev" aria-hidden="true">›</span></td>
            </tr>`;
        })
        .join("");

      const headHtml = isFull
        ? `
            ${renderSortTh(t("calls.thTime"), "time", sortKey, sortDir, "")}
            <th>${esc(t("calls.thSession"))}</th>
            <th>${esc(t("calls.thModel"))}</th>
            <th class="num">${esc(t("calls.thInput"))}</th>
            <th class="num">${esc(t("calls.thCacheRead"))}</th>
            <th class="num">${esc(t("calls.thCacheWrite"))}</th>
            ${renderSortTh(t("calls.thOutput"), "output", sortKey, sortDir)}
            ${renderSortTh(t("calls.thSpeed"), "decode_tps", sortKey, sortDir)}
            ${renderSortTh(t("calls.thContext"), "context", sortKey, sortDir)}
            ${renderSortTh(t("calls.thHit"), "hit_rate", sortKey, sortDir, "num calls-col-hit")}
            ${renderSortTh(t("calls.thCost"), "cost", sortKey, sortDir)}
            <th aria-hidden="true"></th>`
        : `
            ${renderSortTh(t("calls.thTime"), "time", sortKey, sortDir, "")}
            <th>${esc(t("calls.thSession"))}</th>
            <th class="calls-col-model">${esc(t("calls.thModel"))}</th>
            ${renderSortTh(t("calls.thTokens"), "tokens", sortKey, sortDir)}
            ${renderSortTh(t("calls.thHit"), "hit_rate", sortKey, sortDir, "num calls-col-hit")}
            ${renderSortTh(t("calls.thSpeed"), "decode_tps", sortKey, sortDir, "num calls-col-speed")}
            ${renderSortTh(t("calls.thCost"), "cost", sortKey, sortDir)}
            <th aria-hidden="true"></th>`;

      tableHost.innerHTML = `
        <div class="table-wrap calls-table-wrap">
          <table class="data-table">
            <thead>
              <tr>${headHtml}</tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
    }
  }

  // 4. Render Pagination Footer
  const pagerHost = shell.querySelector('[data-role="calls-pager"]');
  if (pagerHost) {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const currentPage = Math.min(page, totalPages - 1);
    const startIdx = total > 0 ? offset + 1 : 0;
    const endIdx = total > 0 ? Math.min(offset + rows.length, total) : 0;
    const rangeText =
      total > 0
        ? t("calls.pagerRange", { start: fmtInt(startIdx), end: fmtInt(endIdx), total: fmtInt(total) })
        : t("calls.pagerEmpty");

    pagerHost.innerHTML = `
      <div class="panel-sub mono">${esc(rangeText)}</div>
      <span class="calls-kbd-hint">${esc(t("calls.kbdHint"))}</span>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-ghost btn-sm" data-pager="prev"${currentPage <= 0 ? " disabled" : ""}>${esc(t("calls.pagerPrev"))}</button>
        <span class="mono" style="font-size:12px;">${esc(t("calls.pagerPage", { cur: fmtInt(currentPage + 1), total: fmtInt(totalPages) }))}</span>
        <button type="button" class="btn btn-ghost btn-sm" data-pager="next"${currentPage >= totalPages - 1 ? " disabled" : ""}>${esc(t("calls.pagerNext"))}</button>
        <select class="select-input calls-pager-size" data-pager="page-size" aria-label="${esc(t("calls.pageSizeAria"))}" style="margin-left:4px;">
          ${[50, 100, 200].map((n) => `<option value="${n}"${limit === n ? " selected" : ""}>${fmtInt(n)} ${lang === "en" ? "rows/page" : "条/页"}</option>`).join("")}
        </select>
      </div>
    `;
  }

  // 5. Bind Date Bar Events
  if (dateBarHost) {
    dateBarHost.onclick = (e) => {
      const stepBtn = e.target.closest("[data-step-day]");
      if (stepBtn && !stepBtn.disabled) {
        ctx.actions.stepDay(Number(stepBtn.dataset.stepDay));
        return;
      }
      const dayPill = e.target.closest("[data-select-day]");
      if (dayPill && dayPill.dataset.selectDay) {
        ctx.actions.selectDay(dayPill.dataset.selectDay);
      }
    };
    const dateInput = dateBarHost.querySelector('[data-role="calls-date-input"]');
    if (dateInput) {
      dateInput.onchange = () => {
        const val = (dateInput.value || "").trim();
        if (ISO_DATE_RE.test(val)) {
          ctx.actions.selectDay(val);
        }
      };
    }
  }

  // 6. Bind Toolbar Events
  if (searchInput) {
    searchInput.oninput = () => {
      const q = searchInput.value;
      ctx.actions.updateUI({ callsQuery: q, callsPage: 0 }, { rerender: false });
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        ctx.actions.reloadCalls();
      }, 280);
    };
  }

  if (kindSelect) {
    kindSelect.onchange = () => {
      ctx.actions.updateUI({ callsKind: kindSelect.value, callsPage: 0 }, { rerender: false });
      ctx.actions.reloadCalls();
    };
  }

  if (unpricedBtn) {
    unpricedBtn.onclick = () => {
      const nextVal = !ctx.state.ui.callsUnpriced;
      ctx.actions.updateUI({ callsUnpriced: nextVal, callsPage: 0 }, { rerender: false });
      ctx.actions.reloadCalls();
    };
  }

  if (densityToggle) {
    densityToggle.onclick = () => {
      ctx.actions.updateUI({ callsDensity: isFull ? "simple" : "full" });
    };
  }

  shell.querySelectorAll('[data-role="calls-view"] button').forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.viewmode === viewMode) return;
      ctx.actions.updateUI({ callsView: btn.dataset.viewmode });
    };
  });

  if (groupsToggleAllBtn) {
    groupsToggleAllBtn.onclick = () => {
      const keys = [...new Set(rows.map(groupKeyOf))];
      const shouldExpand = !keys.some((k) => expandedGroups.has(k));
      for (const k of keys) {
        if (shouldExpand) expandedGroups.add(k);
        else expandedGroups.delete(k);
      }
      tableHost?.querySelectorAll("[data-group-card]").forEach((card) => {
        const body = card.querySelector(".calls-group-body");
        const head = card.querySelector("[data-group-toggle]");
        card.classList.toggle("is-collapsed", !shouldExpand);
        if (body) body.hidden = !shouldExpand;
        if (head) head.setAttribute("aria-expanded", String(shouldExpand));
      });
      groupsToggleAllBtn.textContent = t(shouldExpand ? "calls.groupCollapseAll" : "calls.groupExpandAll");
    };
  }

  const exportToggle = shell.querySelector('[data-role="export-toggle"]');
  const exportMenu = shell.querySelector('[data-role="export-menu"]');
  const setExportOpen = (open) => {
    if (!exportMenu || !exportToggle) return;
    exportMenu.hidden = !open;
    exportToggle.setAttribute("aria-expanded", String(open));
  };
  if (exportToggle && exportMenu) {
    setExportOpen(false);
    exportToggle.onclick = (e) => {
      e.stopPropagation();
      setExportOpen(exportMenu.hidden);
    };
    shell.onclick = (e) => {
      if (!e.target.closest(".calls-export-wrap")) setExportOpen(false);
    };
  }

  const exportCsvBtn = shell.querySelector('[data-role="export-csv"]');
  if (exportCsvBtn) {
    exportCsvBtn.textContent = `${t("calls.exportCsvPage")} · ${fmtInt(rows.length)}`;
    exportCsvBtn.onclick = () => {
      setExportOpen(false);
      if (!rows.length) {
        ctx.actions.toast(t("toast.noExportRows"), "warn");
        return;
      }
      exportRowsCsv(rows, tz);
      ctx.actions.toast(t("toast.exportedCsv", { n: rows.length }), "good");
    };
  }

  const exportJsonBtn = shell.querySelector('[data-role="export-json"]');
  if (exportJsonBtn) {
    exportJsonBtn.textContent = `${t("calls.exportJsonPage")} · ${fmtInt(rows.length)}`;
    exportJsonBtn.onclick = () => {
      setExportOpen(false);
      if (!rows.length) {
        ctx.actions.toast(t("toast.noExportRows"), "warn");
        return;
      }
      exportRowsJson(rows);
      ctx.actions.toast(t("toast.exportedJson", { n: rows.length }), "good");
    };
  }

  // 7. Bind Table & Keyboard Events
  if (tableHost) {
    tableHost.onclick = (e) => {
      const groupToggle = e.target.closest("[data-group-toggle]");
      if (groupToggle) {
        const gk = groupToggle.dataset.groupToggle;
        const card = groupToggle.closest("[data-group-card]");
        const body = card?.querySelector(".calls-group-body");
        const nextExpanded = !expandedGroups.has(gk);
        if (nextExpanded) expandedGroups.add(gk);
        else expandedGroups.delete(gk);
        card?.classList.toggle("is-collapsed", !nextExpanded);
        if (body) body.hidden = !nextExpanded;
        groupToggle.setAttribute("aria-expanded", String(nextExpanded));
        if (groupsToggleAllBtn) {
          const keys = [...new Set(rows.map(groupKeyOf))];
          const anyExp = keys.some((k) => expandedGroups.has(k));
          groupsToggleAllBtn.textContent = t(anyExp ? "calls.groupCollapseAll" : "calls.groupExpandAll");
        }
        return;
      }

      const th = e.target.closest("th[data-sort-key]");
      if (th) {
        const key = th.dataset.sortKey;
        const isSame = (ctx.state.ui.callsSort || "time") === key;
        const nextDir = isSame ? (ctx.state.ui.callsDir === "asc" ? "desc" : "asc") : "desc";
        ctx.actions.updateUI({ callsSort: key, callsDir: nextDir, callsPage: 0 }, { rerender: false });
        ctx.actions.reloadCalls();
        return;
      }

      const tr = e.target.closest("tr[data-row-idx]");
      if (tr) {
        const idx = Number(tr.dataset.rowIdx);
        const row = rows[idx];
        if (row) {
          selectedCallId = row.id || null;
          selectedRowIdx = idx;
          tableHost.querySelectorAll("tr.is-selected").forEach((el) => el.classList.remove("is-selected"));
          tr.classList.add("is-selected");
          tr.focus({ preventScroll: true });
          ctx.actions.openCallDrawer(row);
        }
      }
    };

    tableHost.onkeydown = (e) => {
      if (!rows.length) return;
      const focusedTr = e.target.closest?.("tr[data-row-idx]");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const visible = [...tableHost.querySelectorAll("tr[data-row-idx]")].filter((tr) => tr.offsetParent !== null);
        if (!visible.length) return;
        const curGlobalIdx = focusedTr ? Number(focusedTr.dataset.rowIdx) : selectedRowIdx;
        const pos = visible.findIndex((tr) => Number(tr.dataset.rowIdx) === curGlobalIdx);
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const nextPos = pos < 0 ? (delta > 0 ? 0 : visible.length - 1) : Math.max(0, Math.min(visible.length - 1, pos + delta));
        const tr = visible[nextPos];
        const idx = Number(tr.dataset.rowIdx);
        selectedRowIdx = idx;
        selectedCallId = rows[idx]?.id || null;
        tableHost.querySelectorAll("tr.is-selected").forEach((el) => el.classList.remove("is-selected"));
        tr.classList.add("is-selected");
        tr.focus({ preventScroll: true });
        tr.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && focusedTr) {
        e.preventDefault();
        const row = rows[Number(focusedTr.dataset.rowIdx)];
        if (row) ctx.actions.openCallDrawer(row);
      }
    };
  }

  // 8. Bind Pager Events
  if (pagerHost) {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const goToPage = (nextPage) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
      if (clamped !== (Number(ctx.state.ui.callsPage) || 0)) {
        ctx.actions.updateUI({ callsPage: clamped }, { rerender: false });
        ctx.actions.reloadCalls();
      }
    };

    pagerHost.onclick = (e) => {
      const btn = e.target.closest("button[data-pager]");
      if (!btn || btn.disabled) return;
      const act = btn.dataset.pager;
      const cur = Number(ctx.state.ui.callsPage) || 0;
      if (act === "prev") goToPage(cur - 1);
      else if (act === "next") goToPage(cur + 1);
    };

    const pageSizeSel = pagerHost.querySelector('[data-pager="page-size"]');
    if (pageSizeSel) {
      pageSizeSel.onchange = () => {
        ctx.actions.updateUI({ callsLimit: Number(pageSizeSel.value), callsPage: 0 }, { rerender: false });
        ctx.actions.reloadCalls();
      };
    }
  }
}

export function renderCallDrawerContent(drawerBody, row, ctx) {
  if (!drawerBody) return;
  if (!row) {
    drawerBody.innerHTML = `<div class="empty-state">${esc(t("callDrawer.empty"))}</div>`;
    return;
  }

  const tz = ctx.state.timezone;
  const ctxSize = rowContext(row);
  const totalTok = numVal(row.tokens) || ctxSize + numVal(row.output);
  const cwTotal = numVal(row.cache_write);
  const cw1h = numVal(row.cache_write_1h);
  const cw5m = Math.max(0, cwTotal - cw1h);
  const freshTok = numVal(row.input) + cwTotal + numVal(row.output);
  const pricingSourceLabel =
    row.priced === false
      ? t("callDrawer.sourceUnpriced")
      : row.reported_cost
      ? t("callDrawer.sourceReported")
      : row.estimated
      ? t("callDrawer.sourceEstimated")
      : t("callDrawer.sourceOfficial");
  const agentColor = colorForAgent(row.agent || row.source || "");
  const modelColor = colorForModel(row.model || row.model_label || "");

  const segments = [
    { key: "input", val: numVal(row.input), meta: TYPE_META.input },
    { key: "cache_write", val: cwTotal, meta: TYPE_META.cache_write },
    { key: "cache_read", val: numVal(row.cache_read), meta: TYPE_META.cache_read },
    { key: "output", val: numVal(row.output), meta: TYPE_META.output },
  ];

  const barHtml = segments
    .filter((s) => s.val > 0 && totalTok > 0)
    .map((s) => {
      const pct = (s.val / totalTok) * 100;
      return `<div class="prop-bar-seg" style="width:${pct.toFixed(2)}%;background:${s.meta.color};" title="${esc(s.meta.label)}: ${esc(fmtTokensExact(s.val))} (${pct.toFixed(1)}%)"></div>`;
    })
    .join("");

  const pricingBadge =
    row.priced === false
      ? `<span class="badge badge-warn">${esc(t("callDrawer.badgeUnpriced"))}</span>`
      : row.reported_cost
      ? `<span class="badge badge-good">${esc(t("callDrawer.badgeReported"))}</span>`
      : row.estimated
      ? `<span class="badge badge-muted">${esc(t("callDrawer.badgeEstimated"))}</span>`
      : `<span class="badge badge-good">${esc(t("callDrawer.badgeExact"))}</span>`;

  drawerBody.innerHTML = `
    <div class="drawer-section" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
      <button type="button" class="btn ${row.priced === false && row.model ? "btn-ghost" : "btn-primary"} btn-sm" data-action="open-parent-session"${row.session_id ? "" : " disabled"}>${esc(t("callDrawer.openSession"))}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="filter-call-model"${row.model ? "" : " disabled"}>${esc(t("callDrawer.filterModel"))}</button>
      ${
        row.fingerprint && row.fingerprint !== row.model
          ? `<button type="button" class="btn btn-ghost btn-sm" data-action="filter-call-fp">${esc(t("callDrawer.filterFp"))}</button>`
          : ""
      }
      ${
        row.priced === false && row.model
          ? `<button type="button" class="btn btn-primary btn-sm" data-action="price-call-model">${esc(t("callDrawer.priceModel"))}</button>`
          : ""
      }
      <span style="margin-left:auto;">${pricingBadge}</span>
    </div>

    <div class="drawer-kpis">
      <div class="kpi-card">
        <div class="kpi-label">${esc(t("callDrawer.kpiCost"))}</div>
        <div class="kpi-value mono">${row.priced === false ? esc(t("callDrawer.badgeUnpriced")) : fmtCost(row.cost)}</div>
        <div class="kpi-meta">${esc(pricingSourceLabel)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t("callDrawer.kpiTokens"))}</div>
        <div class="kpi-value mono">${fmtTokens(totalTok)}</div>
        <div class="kpi-meta mono">${fmtTokensExact(totalTok)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t("callDrawer.kpiContext"))}</div>
        <div class="kpi-value mono">${fmtTokens(ctxSize)}</div>
        <div class="kpi-meta">${esc(t("callDrawer.kpiHit", { pct: fmtPct(row.hit_rate) }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t("callDrawer.kpiOutput"))}</div>
        <div class="kpi-value mono">${fmtTokens(row.output)}</div>
        <div class="kpi-meta">${
          (row.decode_tps ?? row.tps) != null
            ? esc(fmtSpeed(row.decode_tps ?? row.tps)) + (row.decode_tps == null ? ` · ${esc(t("models.speedE2eTag"))}` : "")
            : esc(t("callDrawer.kpiShare", { pct: fmtPct(totalTok > 0 ? numVal(row.output) / totalTok : 0) }))
        }</div>
      </div>
    </div>

    ${
      row.duration_ms != null || row.tps != null
        ? `
    <div class="drawer-section">
      <div class="drawer-section-title">${esc(t("callDrawer.secSpeed"))}</div>
      <div class="drawer-kv-grid">
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.e2eSpeed"))}</div>
          <div class="kv-val mono">${esc(fmtSpeed(row.tps))}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.duration"))}</div>
          <div class="kv-val mono">${esc(fmtLatency(row.duration_ms))}</div>
        </div>
        ${
          row.ttft_ms != null
            ? `
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.ttft"))}</div>
          <div class="kv-val mono">${esc(fmtLatency(row.ttft_ms))}</div>
        </div>`
            : ""
        }
        ${
          row.decode_tps != null
            ? `
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.decodeSpeed"))}</div>
          <div class="kv-val mono">${esc(fmtSpeed(row.decode_tps))}</div>
        </div>`
            : ""
        }
      </div>
    </div>`
        : ""
    }

    <div class="drawer-section">
      <div class="drawer-section-title">${esc(t("callDrawer.secBreakdown"))}</div>
      <div class="prop-bar">
        ${barHtml || `<div class="prop-bar-seg" style="width:100%;opacity:0.2;"></div>`}
      </div>
      <div class="drawer-kv-grid">
        <div class="kv-item">
          <div class="kv-label"><span class="dot" style="background:${segments[0].meta.color};margin-right:6px;"></span>${esc(TYPE_META.input.label)}</div>
          <div class="kv-val mono">${fmtTokensExact(row.input)}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label"><span class="dot" style="background:${segments[2].meta.color};margin-right:6px;"></span>${esc(TYPE_META.cache_read.label)}</div>
          <div class="kv-val mono">${fmtTokensExact(row.cache_read)}</div>
        </div>
        <div class="kv-item" title="${esc(t("callDrawer.cw5m"))}: ${fmtTokensExact(cw5m)} · ${esc(t("callDrawer.cw1h"))}: ${fmtTokensExact(cw1h)}">
          <div class="kv-label"><span class="dot" style="background:${segments[1].meta.color};margin-right:6px;"></span>${esc(TYPE_META.cache_write.label)}</div>
          <div class="kv-val mono">${fmtTokensExact(cwTotal)}</div>
          ${cw1h > 0 ? `<div class="row-sub">${esc(t("callDrawer.cwIncl1h", { val: fmtTokensExact(cw1h) }))}</div>` : ""}
        </div>
        <div class="kv-item">
          <div class="kv-label"><span class="dot" style="background:${segments[3].meta.color};margin-right:6px;"></span>${esc(TYPE_META.output.label)}</div>
          <div class="kv-val mono">${fmtTokensExact(row.output)}</div>
        </div>
      </div>
    </div>

    <div class="drawer-section">
      <div class="drawer-section-title">${esc(t("callDrawer.secBilling"))}</div>
      <div class="drawer-kv-grid">
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.billingMethod"))}</div>
          <div class="kv-val">${esc(pricingSourceLabel)}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.netFresh"))}</div>
          <div class="kv-val mono">${fmtTokensExact(freshTok)}</div>
        </div>
      </div>
    </div>

    <div class="drawer-section">
      <div class="drawer-section-title">${esc(t("callDrawer.secMeta"))}</div>
      <div class="drawer-kv-grid">
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.time"))}</div>
          <div class="kv-val mono">${row.time ? esc(fmtClockFull(row.time, tz)) : "—"}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.agentSource"))}</div>
          <div class="kv-val"><span class="dot" style="background:${agentColor};margin-right:5px;"></span>${esc(row.agent || "—")} <span class="mono" style="opacity:0.65;">(${esc(row.source || "—")})</span></div>
        </div>
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.model"))}</div>
          <div class="kv-val"><span class="dot" style="background:${modelColor};margin-right:5px;"></span>${esc(row.model_label || row.model || "—")}</div>
          <div class="row-sub mono">${esc(row.model || "—")}${row.provider ? ` · ${esc(row.provider)}` : ""}</div>
        </div>
        <div class="kv-item">
          <div class="kv-label">${esc(t("callDrawer.kind"))}</div>
          <div class="kv-val mono">${esc(row.kind || "turn")}</div>
        </div>
        <div class="kv-item kv-item-wide">
          <div class="kv-label">${esc(t("callDrawer.session"))}</div>
          <div class="kv-val">${esc(row.session || row.session_id || "—")}</div>
          <div class="row-sub mono">${esc(row.session_id || "—")}</div>
        </div>
        <div class="kv-item kv-item-wide">
          <div class="kv-label">${esc(t("callDrawer.projectPath"))}</div>
          <div class="kv-val">${esc(projectDisplay(row.project, row.project_raw))}</div>
          <div class="row-sub mono">${esc(row.project_raw || "—")}</div>
        </div>
      </div>
      <details class="drawer-raw-fields">
        <summary>${esc(t("callDrawer.rawFields"))}</summary>
        <div class="drawer-kv-grid" style="margin-top:8px;">
          <div class="kv-item">
            <div class="kv-label">${esc(t("callDrawer.rawModel"))}</div>
            <div class="kv-val mono kv-long">${esc(row.raw_model || row.model || "—")}</div>
          </div>
          <div class="kv-item">
            <div class="kv-label">${esc(t("callDrawer.fingerprint"))}</div>
            <div class="kv-val mono kv-long" style="${row.is_variant ? "color:var(--variant-ink);font-weight:600;" : ""}">
              <span>${esc(row.fingerprint || row.raw_model || row.model || "—")}</span>
              ${row.is_variant ? `<span class="badge badge-accent">${esc(t("models.fpVariantBadge"))}</span>` : ""}
            </div>
          </div>
          <div class="kv-item kv-item-wide" style="flex-direction:row;align-items:center;justify-content:space-between;gap:8px;">
            <div style="min-width:0;">
              <div class="kv-label">${esc(t("callDrawer.eventId"))}</div>
              <div class="kv-val mono kv-long">${esc(row.id || "—")}</div>
            </div>
            ${
              row.id
                ? `<button type="button" class="btn btn-ghost btn-sm" data-action="copy-event-id" style="flex-shrink:0;">${esc(t("callDrawer.copyId"))}</button>`
                : ""
            }
          </div>
        </div>
      </details>
    </div>
  `;

  drawerBody.onclick = (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    if (action === "open-parent-session" && row.session_id) {
      ctx.actions.openSessionDrawer(row.source || "", row.session_id);
    } else if (action === "filter-call-model" && row.model) {
      ctx.actions.setFilter("model", row.model);
    } else if (action === "filter-call-fp" && row.fingerprint) {
      ctx.actions.setFilter("fingerprint", row.fingerprint);
    } else if (action === "price-call-model" && row.model) {
      const existing = ctx.data?.by_model?.find((m) => m.id === row.model);
      ctx.actions.openPriceModal(
        existing || { id: row.model, label: row.model_label || row.model, priced: false }
      );
    } else if (action === "copy-event-id" && row.id) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(String(row.id))
          .then(() => ctx.actions.toast(t("toast.copiedEventId"), "good"))
          .catch(() => ctx.actions.toast(t("toast.copyFailed"), "warn"));
      } else {
        ctx.actions.toast(t("toast.clipboardUnsupported"), "warn");
      }
    }
  };
}
