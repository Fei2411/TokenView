/* TokenView — View 2: Clean Cache & Token Mix Analysis */

import {
  esc,
  fmtTokens,
  fmtTokensExact,
  fmtCost,
  fmtPct,
  fmtInt,
  fmtReuse,
  TYPE_META,
  colorForModel,
  colorForProvider,
} from "../format.js";
import {
  renderHitRing,
  renderProportionalBar,
  renderContextHistogram,
} from "../charts.js";
import { t } from "../i18n.js";

const TYPE_ORDER = ["input", "cache_write", "cache_read", "output"];
const cacheTableSort = { key: "cache_read", dir: "desc" };

function sortModels(models, key, dir) {
  const mult = dir === "asc" ? 1 : -1;
  return [...models].sort((a, b) => {
    if (key === "label") return mult * String(a.label || a.id).localeCompare(String(b.label || b.id));
    const av = a[key] == null ? -1 : Number(a[key]);
    const bv = b[key] == null ? -1 : Number(b[key]);
    if (av !== bv) return mult * (av - bv);
    return Number(b.tokens || 0) - Number(a.tokens || 0);
  });
}

export function renderCache(root, ctx) {
  if (!root) return;
  const data = ctx?.data || {};
  const state = ctx?.state || {};
  const ui = state.ui || {};
  const filters = state.filters || {};
  const actions = ctx?.actions || {};

  const totals = data.totals || {};
  const byModel = Array.isArray(data.by_model) ? data.by_model : [];
  const histogram = Array.isArray(data.context_histogram) ? data.context_histogram : [];

  const requestedModelId = ui.cacheModelId || "";
  const selectedModel = requestedModelId ? byModel.find((m) => m.id === requestedModelId) || null : null;
  const scope = selectedModel || totals;
  const costParts = scope.cost_parts || {};
  const totalTokens = Number(scope.tokens || 0);
  const totalCost = Number(scope.cost || 0);
  const cacheTotalCost = Number(costParts.cache_read || 0) + Number(costParts.cache_write || 0);

  // 1. Clean 4-Cell Cache KPI Strip
  const kpiHtml = `
    <section class="kpi-strip">
      <div class="kpi-card is-hero">
        <div class="kpi-label">${esc(t("cache.hitRate"))}</div>
        <div class="kpi-value">${esc(fmtPct(scope.hit_rate || 0))}</div>
        <div class="kpi-meta">${esc(t("cache.reuse", { val: fmtReuse(scope.write_read) }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t("cache.read"))}</div>
        <div class="kpi-value">${esc(fmtTokens(scope.cache_read || 0))}</div>
        <div class="kpi-meta">${esc(fmtCost(costParts.cache_read || 0))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t("cache.write"))}</div>
        <div class="kpi-value">${esc(fmtTokens(scope.cache_write || 0))}</div>
        <div class="kpi-meta">${esc(fmtCost(costParts.cache_write || 0))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(t("cache.totalCost"))}</div>
        <div class="kpi-value">${esc(fmtCost(cacheTotalCost))}</div>
        <div class="kpi-meta">${esc(t("cache.costShare", { pct: fmtPct(totalCost > 0 ? cacheTotalCost / totalCost : 0) }))}</div>
      </div>
    </section>
  `;

  // 2. Clean 2-Column Split: Token Mix | Context Distribution
  const anatomyRows = TYPE_ORDER.map((key) => {
    const info = TYPE_META[key] || { label: key, color: "#94a3b8" };
    const tok = Number(scope[key] || 0);
    const cost = Number(costParts[key] || 0);
    return `
      <tr>
        <td style="padding-left:0;">
          <span class="inline-tag" style="color:var(--text-primary);font-weight:500;">
            <span class="dot" style="background:${info.color};"></span>${esc(info.label)}
          </span>
        </td>
        <td class="num mono" title="${esc(fmtTokensExact(tok))}">${esc(fmtTokens(tok))}</td>
        <td class="num mono" style="color:var(--text-muted);">${esc(fmtPct(totalTokens > 0 ? tok / totalTokens : 0, 1))}</td>
        <td class="num mono" style="padding-right:0;">${esc(fmtCost(cost))}</td>
      </tr>
    `;
  }).join("");

  const splitHtml = `
    <section class="split-panel">
      <div class="split-col">
        <div class="panel-head">
          <div class="panel-title-row">
            <span class="panel-title">${esc(t("cache.anatomyTitle"))}</span>
            <span class="panel-sub">${esc(t("cache.anatomySub"))}</span>
          </div>
          <div id="cacheHitRingMini" style="display:flex;align-items:center;"></div>
        </div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="display:grid;grid-template-columns:48px 1fr;align-items:center;gap:10px;">
              <span class="panel-sub">${esc(t("cache.barTokens"))}</span>
              <div id="cacheBarTokens"></div>
            </div>
            <div style="display:grid;grid-template-columns:48px 1fr;align-items:center;gap:10px;">
              <span class="panel-sub">${esc(t("cache.barCost"))}</span>
              <div id="cacheBarCost"></div>
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="padding-left:0;">${esc(t("cache.thType"))}</th>
                  <th class="num">${esc(t("cache.thTokens"))}</th>
                  <th class="num">${esc(t("cache.thShare"))}</th>
                  <th class="num" style="padding-right:0;">${esc(t("cache.thCost"))}</th>
                </tr>
              </thead>
              <tbody>${anatomyRows}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="split-col">
        <div class="panel-head">
          <div class="panel-title-row">
            <span class="panel-title">${esc(t("cache.contextTitle"))}</span>
            <span class="panel-sub">${esc(t("cache.contextSub", { avg: fmtTokens(scope.avg_context || 0), max: fmtTokens(scope.max_context || 0) }))}</span>
          </div>
        </div>
        <div class="panel-body">
          <div class="chart-stage" id="cacheHistStage" style="min-height:224px;"></div>
        </div>
      </div>
    </section>
  `;

  // 3. Clean Model Cache Table
  const tableHtml = `
    <section class="panel">
      <div class="panel-head">
        <div class="panel-title-row">
          <span class="panel-title">${esc(t("cache.matrixTitle"))}</span>
          <span class="panel-count">${fmtInt(byModel.length)}</span>
        </div>
        <div class="panel-actions">
          <select id="cacheScopeSelect" class="select-input" aria-label="${esc(t("cache.scopeAria"))}">
            <option value="">${esc(t("cache.allModels"))}</option>
            ${byModel
              .map((m) => `<option value="${esc(m.id)}" ${selectedModel?.id === m.id ? "selected" : ""}>${esc(m.label || m.id)}</option>`)
              .join("")}
          </select>
        </div>
      </div>
      <div class="panel-body" style="padding:0;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr id="cacheMatrixHead">
                <th class="sortable" data-sort="label">${esc(t("cache.thModel"))}</th>
                <th class="sortable num" data-sort="calls">${esc(t("cache.thCalls"))}</th>
                <th class="sortable num" data-sort="hit_rate">${esc(t("cache.thHitRate"))}</th>
                <th class="sortable num" data-sort="cache_read">${esc(t("cache.thCacheRead"))}</th>
                <th class="sortable num" data-sort="cache_write">${esc(t("cache.thCacheWrite"))}</th>
                <th class="sortable num" data-sort="input">${esc(t("cache.thUncached"))}</th>
                <th class="sortable num" data-sort="avg_context">${esc(t("cache.thAvgCtx"))}</th>
                <th class="sortable num" data-sort="cost">${esc(t("cache.thCost"))}</th>
              </tr>
            </thead>
            <tbody id="cacheMatrixBody"></tbody>
          </table>
        </div>
      </div>
    </section>
  `;

  root.innerHTML = `<div class="view-stack">${kpiHtml}${splitHtml}${tableHtml}</div>`;

  // Proportional bars
  const barTok = root.querySelector("#cacheBarTokens");
  if (barTok) {
    renderProportionalBar(
      barTok,
      TYPE_ORDER.map((k) => ({ key: k, label: TYPE_META[k].label, value: Number(scope[k] || 0), color: TYPE_META[k].color })),
      { formatVal: fmtTokens }
    );
  }
  const barCost = root.querySelector("#cacheBarCost");
  if (barCost) {
    renderProportionalBar(
      barCost,
      TYPE_ORDER.map((k) => ({ key: k, label: TYPE_META[k].label, value: Number(costParts[k] || 0), color: TYPE_META[k].color })),
      { formatVal: fmtCost }
    );
  }

  // Context histogram
  const histEl = root.querySelector("#cacheHistStage");
  if (histEl) {
    if (histogram.length) renderContextHistogram(histEl, histogram);
    else histEl.innerHTML = `<div class="empty-state">${esc(t("cache.contextEmpty"))}</div>`;
  }

  // Model cache table
  const tbody = root.querySelector("#cacheMatrixBody");
  const theadRow = root.querySelector("#cacheMatrixHead");
  const renderRows = () => {
    if (!tbody) return;
    if (!byModel.length) {
      tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state">${esc(t("common.noData"))}</div></td></tr>`;
      return;
    }
    const sorted = sortModels(byModel, cacheTableSort.key, cacheTableSort.dir);
    tbody.innerHTML = sorted
      .map((m) => {
        const hitPct = Math.max(0, Math.min(100, Number(m.hit_rate || 0) * 100));
        const dotColor = colorForModel(m.id) || colorForProvider(m.provider);
        const isFiltered = filters.model === m.id;
        return `
          <tr class="clickable-row${isFiltered ? " is-active" : ""}" data-model-row="${esc(m.id)}">
            <td>
              <span class="inline-tag" style="color:var(--text-primary);font-weight:500;">
                <span class="dot" style="background:${dotColor};"></span>
                ${esc(m.label || m.id)}
              </span>
            </td>
            <td class="num mono">${esc(fmtInt(m.calls || 0))}</td>
            <td class="num">
              <div class="mono">${esc(fmtPct(m.hit_rate || 0))}</div>
              <div class="mini-bar" style="width:56px;margin-left:auto;margin-top:4px;">
                <div class="mini-bar-fill" style="width:${hitPct.toFixed(1)}%;background:#34c787;"></div>
              </div>
            </td>
            <td class="num mono">${esc(fmtTokens(m.cache_read || 0))}</td>
            <td class="num mono">${esc(fmtTokens(m.cache_write || 0))}</td>
            <td class="num mono">${esc(fmtTokens(m.input || 0))}</td>
            <td class="num mono">${esc(fmtTokens(m.avg_context || 0))}</td>
            <td class="num mono" style="font-weight:550;">${m.priced ? esc(fmtCost(m.cost || 0)) : "—"}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-model-row]").forEach((tr) => {
      tr.addEventListener("click", () => {
        const id = tr.dataset.modelRow;
        if (id) actions.setFilter?.("model", id);
      });
    });

    theadRow?.querySelectorAll("[data-sort]").forEach((th) => {
      const k = th.dataset.sort;
      th.classList.toggle("is-sorted", cacheTableSort.key === k);
      const base = th.dataset.baseLabel || th.textContent.replace(/[ ↑↓]+$/, "");
      th.dataset.baseLabel = base;
      th.textContent = cacheTableSort.key === k ? `${base} ${cacheTableSort.dir === "asc" ? "↑" : "↓"}` : base;
    });
  };
  renderRows();

  theadRow?.querySelectorAll("[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const k = th.dataset.sort;
      if (cacheTableSort.key === k) cacheTableSort.dir = cacheTableSort.dir === "desc" ? "asc" : "desc";
      else { cacheTableSort.key = k; cacheTableSort.dir = k === "label" ? "asc" : "desc"; }
      renderRows();
    });
  });

  root.querySelector("#cacheScopeSelect")?.addEventListener("change", (e) => {
    actions.updateUI?.({ cacheModelId: e.target.value });
  });
}
