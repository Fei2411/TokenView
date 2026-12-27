/* TokenView — View 3: Sessions & Projects Workbench + Session Deep-Dive Drawer */

import {
  esc,
  fmtTokens,
  fmtTokensExact,
  fmtCost,
  fmtPct,
  fmtInt,
  fmtReuse,
  fmtDuration,
  fmtSpeed,
  fmtLatency,
  fmtClock,
  fmtClockFull,
  colorForAgent,
  colorForModel,
} from "../format.js";
import { renderSessionTimeline } from "../charts.js";
import { getLang, t as tr, projectDisplay } from "../i18n.js";

function sessionSortOptions() {
  return [
    { id: "tokens", label: tr("sess.sort.tokens") },
    { id: "cost", label: tr("sess.sort.cost") },
    { id: "calls", label: tr("sess.sort.calls") },
    { id: "hit_rate", label: tr("sess.sort.hit_rate") },
    { id: "max_context", label: tr("sess.sort.max_context") },
    { id: "last", label: tr("sess.sort.last") },
  ];
}

function projectSortOptions() {
  return [
    { id: "tokens", label: tr("sess.sort.tokens") },
    { id: "cost", label: tr("sess.sort.cost") },
    { id: "calls", label: tr("sess.sort.calls") },
    { id: "hit_rate", label: tr("sess.sort.hit_rate") },
    { id: "max_context", label: tr("sess.sort.max_context_proj") },
    { id: "last", label: tr("sess.sort.last_proj") },
  ];
}

function numVal(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function sessionDurationMs(s) {
  if (typeof s.duration_ms === "number" && s.duration_ms >= 0) return s.duration_ms;
  if (s.last && s.first && s.last >= s.first) return s.last - s.first;
  return 0;
}

function hitTone(rate) {
  const r = numVal(rate);
  if (r >= 0.75) return "var(--good, #10b981)";
  if (r >= 0.4) return "var(--warn, #f59e0b)";
  return "var(--muted, #94a3b8)";
}

function matchesSearch(haystackParts, query) {
  if (!query) return true;
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const joined = haystackParts.filter(Boolean).join(" ").toLowerCase();
  return terms.every((t) => joined.includes(t));
}

function sortRows(rows, sortKey, dir, mode) {
  const mult = dir === "asc" ? 1 : -1;
  const copy = rows.slice();
  copy.sort((a, b) => {
    let av;
    let bv;
    if (sortKey === "max_context" && mode === "projects") {
      av = numVal(a.max_context || a.avg_context);
      bv = numVal(b.max_context || b.avg_context);
    } else {
      av = numVal(a[sortKey]);
      bv = numVal(b[sortKey]);
    }
    if (av !== bv) return (av - bv) * mult;
    return (numVal(b.tokens) - numVal(a.tokens));
  });
  return copy;
}

function renderHitCell(rate) {
  const r = Math.max(0, Math.min(1, numVal(rate)));
  const pct = (r * 100).toFixed(1);
  return `
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;min-width:74px;">
      <span class="mono" style="font-size:12px;">${fmtPct(r)}</span>
      <div class="mini-bar" style="width:68px;">
        <div class="mini-bar-fill" style="width:${pct}%;background:${hitTone(r)};"></div>
      </div>
    </div>
  `;
}

function renderModelBadges(models) {
  const list = Array.isArray(models) ? models : [];
  if (!list.length) return `<span style="color:var(--text-muted);">—</span>`;
  const first = list[0];
  const extra = list.length - 1;
  const titleAttr = esc(list.join(" · "));
  return `<span class="inline-tag" title="${titleAttr}" style="max-width:150px;"><span class="dot" style="background:${colorForModel(first)};width:6px;height:6px;"></span><span style="overflow:hidden;text-overflow:ellipsis;">${esc(first)}</span>${extra > 0 ? `<span style="color:var(--text-muted);font-size:11px;">+${extra}</span>` : ""}</span>`;
}

function renderSortHeader(label, key, currentSort, currentDir, extraClass = "num") {
  const isSorted = currentSort === key;
  const arrow = isSorted ? (currentDir === "asc" ? " ↑" : " ↓") : "";
  return `<th class="${extraClass} sortable ${isSorted ? "is-sorted" : ""}" data-sort-key="${esc(key)}" style="cursor:pointer;user-select:none;">${esc(label)}${arrow}</th>`;
}

function renderSessionsTable(sessions, ctx) {
  const { ui, filters, timezone } = ctx.state;
  const sortKey = ui.sessionSort || "tokens";
  const sortDir = ui.sessionSortDir || "desc";

  if (!sessions.length) {
    return `
      <div class="empty-state">
        <div style="font-size:14px;font-weight:600;margin-bottom:4px;">${esc(tr("sess.emptyTitle"))}</div>
        <div style="font-size:12px;opacity:0.75;">${esc(tr("sess.emptySub"))}</div>
      </div>
    `;
  }

  const rowsHtml = sessions
    .map((s) => {
      const dur = sessionDurationMs(s);
      const isFiltered =
        filters.session === s.id &&
        (!filters.session_source || filters.session_source === s.source);
      const agentColor = colorForAgent(s.agent || s.source || "");
      const projSub = s.project_path || (s.project && s.project !== "未记录" ? s.project : "");
      return `
        <tr class="clickable-row${isFiltered ? " is-active" : ""}" data-session-source="${esc(s.source || "")}" data-session-id="${esc(s.id || "")}">
          <td style="max-width:230px;">
            <div class="row-title" title="${esc(s.label || s.id)}">${esc(s.label || s.id)}</div>
            <div class="row-sub" title="${esc(projSub || s.id)}">${esc(projSub || s.id)}</div>
          </td>
          <td>
            <span class="inline-tag">
              <span class="dot" style="background:${agentColor};width:6px;height:6px;"></span>${esc(s.agent || s.source || "—")}
            </span>
          </td>
          <td style="max-width:165px;">
            ${renderModelBadges(s.models)}
            ${
              Array.isArray(s.variant_fingerprints) && s.variant_fingerprints.length
                ? `<div style="margin-top:3px;"><span class="badge badge-accent mono" style="font-size:10.5px;padding:1px 5px;" title="${esc(s.variant_fingerprints.join(", "))}">${esc(s.variant_fingerprints[0])}${s.variant_fingerprints.length > 1 ? ` +${s.variant_fingerprints.length - 1}` : ""}</span></div>`
                : ""
            }
          </td>
          <td class="num">
            <div class="mono">${fmtInt(s.calls)}</div>
            <div class="row-sub">${dur > 0 ? esc(fmtDuration(dur)) : esc(tr("common.singleTurn"))}</div>
          </td>
          <td class="num">
            <div class="mono">${fmtTokens(s.max_context)}</div>
            <div class="row-sub">${esc(tr("sess.avgPrefix", { val: fmtTokens(s.avg_context) }))}</div>
          </td>
          <td class="num">${renderHitCell(s.hit_rate)}</td>
          <td class="num">
            <div class="mono" title="${esc(fmtTokensExact(s.tokens))} tokens">${fmtTokens(s.tokens)}</div>
            <div class="row-sub">${esc(tr("sess.newPrefix", { val: fmtTokens(s.fresh) }))}</div>
          </td>
          <td class="num">
            <div class="mono" style="font-weight:550;">${fmtCost(s.cost)}</div>
            <div class="row-sub">${esc(tr("sess.avgPrefix", { val: fmtCost(s.calls > 0 ? numVal(s.cost) / s.calls : 0) }))}</div>
          </td>
          <td class="num mono" style="white-space:nowrap;color:var(--text-muted);font-size:12px;">${s.last ? esc(fmtClock(s.last, timezone)) : "—"}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>${esc(tr("sess.thSessionProj"))}</th>
            <th>${esc(tr("sess.thAgent"))}</th>
            <th>${esc(tr("sess.thModel"))}</th>
            ${renderSortHeader(tr("sess.thCalls"), "calls", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thContext"), "max_context", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thHitRate"), "hit_rate", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thTokens"), "tokens", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thCost"), "cost", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thActive"), "last", sortKey, sortDir)}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderProjectsTable(projects, ctx) {
  const { ui, filters } = ctx.state;
  const sortKey = ui.sessionSort || "tokens";
  const sortDir = ui.sessionSortDir || "desc";

  if (!projects.length) {
    return `
      <div class="empty-state">
        <div style="font-size:14px;font-weight:600;margin-bottom:4px;">${esc(tr("sess.emptyProjTitle"))}</div>
        <div style="font-size:12px;opacity:0.75;">${esc(tr("sess.emptyProjSub"))}</div>
      </div>
    `;
  }

  const rowsHtml = projects
    .map((p) => {
      const isFiltered = filters.project === p.id;
      const agents = Array.isArray(p.agents) ? p.agents : [];
      const agentBadges = agents.length
        ? agents
            .map(
              (a) =>
                `<span class="badge badge-muted"><span class="dot" style="background:${colorForAgent(a)};"></span>${esc(a)}</span>`
            )
            .join("")
        : `<span class="badge badge-muted">—</span>`;
      const pLabel = projectDisplay(p.label, p.id);
      return `
        <tr class="clickable-row${isFiltered ? " is-active" : ""}" data-project-id="${esc(p.id || "")}">
          <td style="max-width:300px;">
            <div class="row-title" style="display:flex;align-items:center;gap:6px;">
              <span>${esc(pLabel)}</span>
              ${isFiltered ? `<span class="badge badge-accent">${esc(tr("common.filtered"))}</span>` : ""}
            </div>
            <div class="row-sub" title="${esc(p.project_path || p.id || "")}">${esc(p.project_path || (p.id === "-" ? tr("common.unrecordedWorkdir") : p.id))}</div>
          </td>
          <td>
            <div style="display:flex;flex-wrap:wrap;gap:4px;">${agentBadges}</div>
          </td>
          <td class="num mono">${fmtInt(p.sessions)}</td>
          <td class="num mono">${fmtInt(p.calls)}</td>
          <td class="num">
            <div class="mono">${fmtTokens(p.avg_context)}</div>
            <div class="row-sub">${esc(tr("sess.peakPrefix", { val: fmtTokens(p.max_context) }))}</div>
          </td>
          <td class="num">${renderHitCell(p.hit_rate)}</td>
          <td class="num">
            <div class="mono" title="${esc(fmtTokensExact(p.tokens))} tokens">${fmtTokens(p.tokens)}</div>
            <div class="row-sub">${esc(tr("sess.freshPrefix", { val: fmtTokens(p.fresh) }))}</div>
          </td>
          <td class="num mono">${fmtCost(p.cost)}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>${esc(tr("sess.thProjName"))}</th>
            <th>${esc(tr("sess.thProjAgents"))}</th>
            <th class="num">${esc(tr("sess.thProjSessions"))}</th>
            ${renderSortHeader(tr("sess.thProjCalls"), "calls", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thProjCtx"), "max_context", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thProjHit"), "hit_rate", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thProjTokens"), "tokens", sortKey, sortDir)}
            ${renderSortHeader(tr("sess.thProjCost"), "cost", sortKey, sortDir)}
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

export function renderSessions(root, ctx) {
  if (!root) return;
  const data = ctx.data;
  if (!data) {
    root.innerHTML = `<div class="panel"><div class="empty-state">${esc(tr("sess.loading"))}</div></div>`;
    return;
  }

  const lang = getLang();
  const allSessions = Array.isArray(data.by_session) ? data.by_session : [];
  const sessionsTotal = Number.isFinite(Number(data.sessions_total)) ? Number(data.sessions_total) : allSessions.length;
  const sessionsTruncated = Boolean(data.sessions_truncated);
  const allProjects = Array.isArray(data.by_project) ? data.by_project : [];
  const ui = ctx.state.ui;
  const tab = ui.sessionTab === "projects" ? "projects" : "sessions";
  const sortKey = ui.sessionSort || "tokens";
  const sortDir = ui.sessionSortDir === "asc" ? "asc" : "desc";
  const searchVal = ui.sessionSearch || "";
  const sortOptions = tab === "projects" ? projectSortOptions() : sessionSortOptions();

  // Build static shell once per view mount or language switch without stealing input focus
  let shell = root.querySelector('[data-sessions-shell="1"]');
  const wasFocusedSearch =
    shell && document.activeElement && document.activeElement.dataset.role === "session-search";

  if (!shell || shell.dataset.lang !== lang) {
    root.innerHTML = `
      <div class="view-stack" data-sessions-shell="1" data-lang="${esc(lang)}">
        <div class="panel" data-role="sessions-table-panel">
          <div class="panel-head" style="border-bottom:1px solid var(--border-subtle);">
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <div class="segmented sm" data-role="session-tabs">
                <button type="button" data-tab="sessions"></button>
                <button type="button" data-tab="projects"></button>
              </div>
              <span class="panel-sub" data-role="sessions-hint"></span>
            </div>
            <div class="panel-actions">
              <input type="search" class="search-input" data-role="session-search" placeholder="${esc(tr("sess.searchPlaceholder"))}" autocomplete="off" />
              <select class="select-input" data-role="session-sort" aria-label="${esc(tr("common.sortField"))}"></select>
              <button type="button" class="btn btn-ghost btn-sm" data-role="session-sort-dir" title="${esc(tr("common.toggleSortDir"))}"></button>
            </div>
          </div>
          <div class="panel-body" data-role="sessions-table-body" style="padding:0;"></div>
        </div>
      </div>
    `;
    shell = root.querySelector('[data-sessions-shell="1"]');
  }

  // Update tab labels & active state
  const tabBtns = shell.querySelectorAll('[data-role="session-tabs"] button');
  tabBtns.forEach((btn) => {
    const t = btn.dataset.tab;
    btn.textContent =
      t === "sessions"
        ? tr("sess.tabSessions", { n: fmtInt(sessionsTotal) })
        : tr("sess.tabProjects", { n: fmtInt(allProjects.length) });
    btn.classList.toggle("active", t === tab);
  });

  const hintEl = shell.querySelector('[data-role="sessions-hint"]');
  if (hintEl) {
    hintEl.textContent =
      tab === "sessions"
        ? sessionsTruncated
          ? tr("sess.hintTrunc", { shown: fmtInt(allSessions.length), total: fmtInt(sessionsTotal) })
          : tr("sess.hintSessions")
        : tr("sess.hintProjects");
  }

  // Sync search input value only if not currently focused
  const searchInput = shell.querySelector('[data-role="session-search"]');
  if (searchInput && !wasFocusedSearch && searchInput.value !== searchVal) {
    searchInput.value = searchVal;
  }

  // Update sort dropdown
  const sortSelect = shell.querySelector('[data-role="session-sort"]');
  if (sortSelect) {
    sortSelect.innerHTML = sortOptions
      .map((opt) => `<option value="${esc(opt.id)}"${opt.id === sortKey ? " selected" : ""}>${esc(tr("sess.sortPrefix", { label: opt.label }))}</option>`)
      .join("");
  }

  const dirBtn = shell.querySelector('[data-role="session-sort-dir"]');
  if (dirBtn) {
    dirBtn.textContent = sortDir === "asc" ? tr("common.asc") : tr("common.desc");
  }

  const tableHost = shell.querySelector('[data-role="sessions-table-body"]');

  function renderBody(queryStr, curTab, curSort, curDir) {
    const filtered =
      curTab === "sessions"
        ? allSessions.filter((s) =>
            matchesSearch(
              [s.label, s.project, s.project_path, s.agent, s.source, s.id, ...(s.models || []), ...(s.variant_fingerprints || [])],
              queryStr
            )
          )
        : allProjects.filter((p) =>
            matchesSearch([p.label, p.project_path, p.id, ...(p.agents || [])], queryStr)
          );

    const sorted = sortRows(filtered, curSort, curDir, curTab);

    if (tableHost) {
      tableHost.innerHTML =
        curTab === "sessions"
          ? renderSessionsTable(sorted, ctx)
          : renderProjectsTable(sorted, ctx);
    }
  }

  renderBody(searchVal, tab, sortKey, sortDir);

  // Bind listeners cleanly via replacing handlers on shell elements (using properties to avoid duplicate listeners)
  tabBtns.forEach((btn) => {
    btn.onclick = () => {
      const nextTab = btn.dataset.tab;
      if (nextTab && nextTab !== ctx.state.ui.sessionTab) {
        ctx.actions.updateUI({ sessionTab: nextTab });
      }
    };
  });

  if (searchInput) {
    searchInput.oninput = () => {
      const nextQ = searchInput.value;
      ctx.actions.updateUI({ sessionSearch: nextQ }, { rerender: false });
      renderBody(nextQ, ctx.state.ui.sessionTab || "sessions", ctx.state.ui.sessionSort || "tokens", ctx.state.ui.sessionSortDir || "desc");
    };
  }

  if (sortSelect) {
    sortSelect.onchange = () => {
      ctx.actions.updateUI({ sessionSort: sortSelect.value });
    };
  }

  if (dirBtn) {
    dirBtn.onclick = () => {
      const nextDir = ctx.state.ui.sessionSortDir === "asc" ? "desc" : "asc";
      ctx.actions.updateUI({ sessionSortDir: nextDir });
    };
  }

  if (tableHost) {
    tableHost.onclick = (e) => {
      // Sortable header click
      const th = e.target.closest("th[data-sort-key]");
      if (th) {
        const key = th.dataset.sortKey;
        const isSame = (ctx.state.ui.sessionSort || "tokens") === key;
        const nextDir = isSame ? (ctx.state.ui.sessionSortDir === "asc" ? "desc" : "asc") : "desc";
        ctx.actions.updateUI({ sessionSort: key, sessionSortDir: nextDir });
        return;
      }

      // Action buttons inside session row
      const actionBtn = e.target.closest("button[data-action]");
      if (actionBtn) {
        e.stopPropagation();
        const action = actionBtn.dataset.action;
        if (action === "inspect-session") {
          ctx.actions.openSessionDrawer(actionBtn.dataset.source || "", actionBtn.dataset.id || "");
        } else if (action === "filter-session") {
          ctx.actions.setFilter("session", actionBtn.dataset.id || "", { source: actionBtn.dataset.source || "" });
        }
        return;
      }

      // Row clicks
      const sessionRow = e.target.closest("tr[data-session-id]");
      if (sessionRow) {
        ctx.actions.openSessionDrawer(
          sessionRow.dataset.sessionSource || "",
          sessionRow.dataset.sessionId || ""
        );
        return;
      }

      const projectRow = e.target.closest("tr[data-project-id]");
      if (projectRow) {
        ctx.actions.setFilter("project", projectRow.dataset.projectId || "");
      }
    };
  }
}

export function renderSessionDrawerContent(drawerBody, detail, ctx) {
  if (!drawerBody) return;
  if (!detail) {
    drawerBody.innerHTML = `<div class="empty-state">${esc(tr("sessDrawer.noDetail"))}</div>`;
    return;
  }

  const t = detail.totals || {};
  const turns = Array.isArray(detail.turns) ? detail.turns : [];
  const models = Array.isArray(detail.models) ? detail.models : [];
  const switches = Array.isArray(detail.model_switches) ? detail.model_switches : [];
  const fps = Array.isArray(detail.fingerprints) ? detail.fingerprints : [];
  const fpSwitches = Array.isArray(detail.fingerprint_switches) ? detail.fingerprint_switches : [];
  const tz = ctx.state.timezone;
  const isFiltered =
    ctx.state.filters.session === detail.id &&
    (!ctx.state.filters.session_source || ctx.state.filters.session_source === detail.source);
  const dur =
    t.last && t.first && t.last >= t.first
      ? fmtDuration(t.last - t.first)
      : turns.length > 1 && turns[turns.length - 1].time >= turns[0].time
      ? fmtDuration(turns[turns.length - 1].time - turns[0].time)
      : tr("common.singleTurn");
  const agentColor = colorForAgent(detail.agent || detail.source || "");

  const modelPillsHtml = models.length
    ? models
        .map(
          (m) => `
            <button type="button" class="chip" data-action="filter-model" data-model="${esc(m.id || "")}" title="${esc(tr("sessDrawer.filterModelTitle"))}">
              <span class="dot" style="background:${colorForModel(m.id || m.label || "")};"></span>
              <span>${esc(m.label || m.id)}</span>
              <span class="mono" style="opacity:0.75;">${esc(tr("common.callsShort", { n: fmtInt(m.calls) }))} · ${fmtTokens(m.tokens)} · ${fmtCost(m.cost)} · ${fmtPct(m.hit_rate)}${(m.decode_tps ?? m.tps) != null ? ` · ${esc(fmtSpeed(m.decode_tps ?? m.tps))}` : ""}</span>
            </button>
          `
        )
        .join("")
    : `<span class="badge badge-muted">${esc(tr("sessDrawer.noModels"))}</span>`;

  const switchesHtml = switches.length
    ? `
      <div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">
        <div style="font-size:12px;font-weight:600;opacity:0.8;">${esc(tr("sessDrawer.switchesTitle", { n: switches.length }))}</div>
        ${switches
          .map(
            (sw) => `
              <div class="kv-item" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;">
                <span class="mono" style="font-size:12px;">#${fmtInt(sw.turn)} · ${sw.time ? esc(fmtClock(sw.time, tz)) : "—"}</span>
                <span style="font-size:12px;">
                  <span class="badge badge-muted">${esc(sw.from || "—")}</span>
                  <span style="margin:0 4px;opacity:0.6;">→</span>
                  <span class="badge badge-accent">${esc(sw.to || "—")}</span>
                </span>
              </div>
            `
          )
          .join("")}
      </div>
    `
    : "";

  const showFpSection = fps.some((f) => f.is_variant || (f.fingerprint && f.fingerprint !== f.model) || (f.raw_model && f.raw_model !== f.model)) || fps.length > 1;
  const fpPillsHtml = showFpSection
    ? `
      <div style="margin-top:12px;">
        <div class="drawer-section-title" style="margin-bottom:6px;">${esc(tr("sessDrawer.fpTitle"))}</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${fps
            .map(
              (f) => `
                <button type="button" class="chip" data-action="filter-fingerprint" data-fp="${esc(f.fingerprint || "")}" title="${esc(tr("sessDrawer.filterFpTitle"))}${f.raw_model && f.raw_model !== f.fingerprint ? ` · ${esc(f.raw_model)}` : ""}">
                  <span class="dot" style="background:${f.is_variant ? "#8b74f9" : colorForModel(f.model || "")};"></span>
                  <span class="mono" style="font-size:12px;font-weight:${f.is_variant ? "650" : "500"};">${esc(f.fingerprint)}</span>
                  ${f.raw_model && f.raw_model !== f.fingerprint ? `<span class="mono" style="font-size:11px;opacity:0.65;">(${esc(f.raw_model)})</span>` : ""}
                  ${f.is_variant ? `<span class="badge badge-accent" style="font-size:10px;padding:1px 4px;">${esc(tr("models.fpVariantBadge"))}</span>` : ""}
                  <span class="mono" style="opacity:0.75;">${esc(tr("common.callsShort", { n: fmtInt(f.calls) }))}</span>
                </button>
              `
            )
            .join("")}
        </div>
      </div>
    `
    : "";

  const fpSwitchesHtml = fpSwitches.length
    ? `
      <div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">
        <div style="font-size:12px;font-weight:600;opacity:0.8;">${esc(tr("sessDrawer.fpSwitchesTitle", { n: fpSwitches.length }))}</div>
        ${fpSwitches
          .slice(0, 20)
          .map(
            (sw) => `
              <div class="kv-item" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;">
                <span class="mono" style="font-size:12px;">#${fmtInt(sw.turn)} · ${sw.time ? esc(fmtClock(sw.time, tz)) : "—"}</span>
                <span style="font-size:12px;">
                  <span class="badge badge-muted mono">${esc(sw.from || "—")}</span>
                  <span style="margin:0 4px;opacity:0.6;">→</span>
                  <span class="badge badge-accent mono">${esc(sw.to || "—")}</span>
                </span>
              </div>
            `
          )
          .join("")}
      </div>
    `
    : "";

  const turnsRowsHtml = turns.length
    ? turns
        .map((turn, idx) => {
          const turnIdx = turn.index ?? idx + 1;
          const ctxVal = turn.context ?? (numVal(turn.input) + numVal(turn.cache_read) + numVal(turn.cache_write));
          const mLabel = turn.model_label || turn.model || "—";
          const showFpSub = turn.fingerprint && (turn.is_variant || turn.fingerprint !== turn.model);
          const kindTag =
            turn.kind === "compaction"
              ? ` <span class="badge badge-accent">${esc(tr("sessDrawer.tagCompaction"))}</span>`
              : turn.kind === "memory"
              ? ` <span class="badge badge-muted">${esc(tr("sessDrawer.tagMemory"))}</span>`
              : "";
          return `
            <tr class="clickable-row" data-turn-idx="${idx}">
              <td class="mono" style="opacity:0.7;">#${fmtInt(turnIdx)}</td>
              <td class="mono" style="white-space:nowrap;">${turn.time ? esc(fmtClock(turn.time, tz)) : "—"}</td>
              <td style="max-width:185px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(mLabel)}${turn.fingerprint ? ` · ${esc(turn.fingerprint)}` : ""}">
                <div><span class="dot" style="background:${colorForModel(turn.model || mLabel)};margin-right:5px;"></span>${esc(mLabel)}${kindTag}</div>
                ${showFpSub ? `<div class="row-sub mono" style="${turn.is_variant ? "color:var(--accent, #8b74f9);font-weight:600;" : ""}">${esc(turn.fingerprint)}</div>` : ""}
              </td>
              <td class="num mono">${fmtTokens(ctxVal)}</td>
              <td class="num mono" style="color:${hitTone(turn.hit_rate)};">${fmtPct(turn.hit_rate)}</td>
              <td class="num mono">${fmtTokens(turn.output)}</td>
              <td class="num mono" style="white-space:nowrap;" title="${turn.duration_ms != null ? esc(`${turn.decode_tps != null ? `${tr("callDrawer.decodeSpeed")}: ${fmtSpeed(turn.decode_tps)} · ` : ""}${fmtLatency(turn.duration_ms)}`) : ""}">
                <div>${esc(fmtSpeed(turn.decode_tps ?? turn.tps))}</div>
                ${turn.decode_tps != null && turn.duration_ms != null && turn.ttft_ms != null ? `<div class="row-sub">${esc(fmtLatency(turn.duration_ms - turn.ttft_ms))}</div>` : turn.duration_ms != null ? `<div class="row-sub">${esc(fmtLatency(turn.duration_ms))}${turn.tps != null ? ` · ${esc(tr("models.speedE2eTag"))}` : ""}</div>` : ""}
              </td>
              <td class="num mono">${turn.priced === false ? `<span class="badge badge-warn">${esc(tr("sessDrawer.tagUnpriced"))}</span>` : fmtCost(turn.cost)}</td>
            </tr>
          `;
        })
        .join("")
    : `<tr><td colspan="8"><div class="empty-state">${esc(tr("sessDrawer.noTurns"))}</div></td></tr>`;

  const projBadge = detail.project_path || (detail.project && detail.project !== "未记录" ? detail.project : "");
  drawerBody.innerHTML = `
    <div class="drawer-section" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
        <button type="button" class="btn ${isFiltered ? "btn-primary" : "btn-ghost"} btn-sm" data-action="toggle-session-filter">
          ${esc(isFiltered ? tr("sessDrawer.unfilter") : tr("sessDrawer.filter"))}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="view-session-calls">${esc(tr("sessDrawer.viewCalls"))}</button>
        ${
          detail.project_raw && detail.project_raw !== "-"
            ? `<button type="button" class="btn btn-ghost btn-sm" data-action="filter-project">${esc(tr("sessDrawer.filterProject"))}</button>`
            : ""
        }
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;opacity:0.8;">
        <span class="badge badge-muted"><span class="dot" style="background:${agentColor};"></span>${esc(detail.agent || detail.source || "—")}</span>
        ${projBadge ? `<span class="badge badge-muted" title="${esc(detail.project_raw || "")}">${esc(projBadge)}</span>` : ""}
        <span class="badge badge-muted">${esc(tr("sessDrawer.duration", { dur }))}</span>
      </div>
    </div>

    <div class="drawer-kpis">
      <div class="kpi-card">
        <div class="kpi-label">${esc(tr("sessDrawer.kpiCost"))}</div>
        <div class="kpi-value mono">${fmtCost(t.cost)}</div>
        <div class="kpi-meta">${esc(tr("sessDrawer.kpiAvgTurn", { val: fmtCost((t.calls || turns.length) > 0 ? numVal(t.cost) / (t.calls || turns.length) : 0) }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(tr("sessDrawer.kpiTokens"))}</div>
        <div class="kpi-value mono">${fmtTokens(t.tokens)}</div>
        <div class="kpi-meta">${esc(tr("sessDrawer.kpiFreshReuse", { fresh: fmtTokens(t.fresh), reuse: fmtReuse(t.write_read) }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(tr("sessDrawer.kpiHit"))}</div>
        <div class="kpi-value mono">${fmtPct(t.hit_rate)}</div>
        <div class="kpi-meta">${esc(tr("sessDrawer.kpiReadWrite", { read: fmtTokens(t.cache_read), write: fmtTokens(t.cache_write) }))}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${esc(tr("sessDrawer.kpiTurnsCtx"))}</div>
        <div class="kpi-value mono">${esc(tr("common.turnsUnit", { n: fmtInt(t.calls || turns.length) }))}</div>
        <div class="kpi-meta">${esc(tr("sessDrawer.kpiPeakAvg", { max: fmtTokens(t.max_context), avg: fmtTokens(t.avg_context) }))}</div>
      </div>
    </div>

    <div class="drawer-section">
      <div class="panel-head" style="padding:0 0 8px 0;">
        <div>
          <div class="panel-title">${esc(tr("sessDrawer.timelineTitle"))}</div>
          <div class="panel-sub">${esc(tr("sessDrawer.timelineSub"))}${switches.length ? esc(tr("sessDrawer.timelineSwitches", { n: switches.length })) : ""}</div>
        </div>
        ${
          detail.truncated
            ? `<span class="badge badge-warn">${esc(tr("sessDrawer.truncated", { shown: fmtInt(turns.length), total: fmtInt(detail.total_turns) }))}</span>`
            : ""
        }
      </div>
      <div class="chart-stage" data-role="session-timeline" style="min-height:210px;"></div>
    </div>

    <div class="drawer-section">
      <div class="drawer-section-title">${esc(tr("sessDrawer.modelsTitle"))}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">${modelPillsHtml}</div>
      ${fpPillsHtml}
      ${switchesHtml}
      ${fpSwitchesHtml}
    </div>

    <div class="drawer-section">
      <div class="panel-head" style="padding:0 0 8px 0;">
        <div class="panel-title">${esc(tr("sessDrawer.turnsTitle", { n: fmtInt(turns.length) }))}</div>
        <div class="panel-sub">${esc(tr("sessDrawer.turnsSub"))}</div>
      </div>
      <div class="turn-list table-wrap" style="max-height:340px;overflow-y:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>#</th>
              <th>${esc(tr("sessDrawer.thTime"))}</th>
              <th>${esc(tr("sessDrawer.thModel"))}</th>
              <th class="num">${esc(tr("sessDrawer.thContext"))}</th>
              <th class="num">${esc(tr("sessDrawer.thHitRate"))}</th>
              <th class="num">${esc(tr("sessDrawer.thOutput"))}</th>
              <th class="num">${esc(tr("sessDrawer.thSpeed"))}</th>
              <th class="num">${esc(tr("sessDrawer.thCost"))}</th>
            </tr>
          </thead>
          <tbody>${turnsRowsHtml}</tbody>
        </table>
      </div>
      <div style="margin-top:8px;font-size:11px;opacity:0.65;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
        <span class="mono">Session ID: ${esc(detail.id || "—")}</span>
        ${t.first ? `<span>${esc(fmtClockFull(t.first, tz))} → ${esc(fmtClockFull(t.last || t.first, tz))}</span>` : ""}
      </div>
    </div>
  `;

  // Render turn-by-turn timeline SVG chart
  const chartEl = drawerBody.querySelector('[data-role="session-timeline"]');
  if (chartEl) {
    renderSessionTimeline(chartEl, turns, switches);
  }

  // Bind drawer interactions
  drawerBody.onclick = (e) => {
    const btn = e.target.closest("button[data-action]");
    if (btn) {
      const action = btn.dataset.action;
      if (action === "toggle-session-filter") {
        ctx.actions.setFilter("session", detail.id, { source: detail.source || "" });
      } else if (action === "view-session-calls") {
        if (
          ctx.state.filters.session !== detail.id ||
          (detail.source && ctx.state.filters.session_source !== detail.source)
        ) {
          ctx.actions.setFilter("session", detail.id, { source: detail.source || "", forceOn: true });
        }
        ctx.actions.setView("calls");
      } else if (action === "filter-project" && detail.project_raw) {
        ctx.actions.setFilter("project", detail.project_raw);
      } else if (action === "filter-model" && btn.dataset.model) {
        ctx.actions.setFilter("model", btn.dataset.model);
      } else if (action === "filter-fingerprint" && btn.dataset.fp) {
        ctx.actions.setFilter("fingerprint", btn.dataset.fp);
      }
      return;
    }

    const turnTr = e.target.closest("tr[data-turn-idx]");
    if (turnTr) {
      const idx = Number(turnTr.dataset.turnIdx);
      const turn = turns[idx];
      if (turn) {
        ctx.actions.openCallDrawer({
          ...turn,
          source: detail.source,
          agent: detail.agent,
          session_id: detail.id,
          session: detail.label || detail.id,
          project: detail.project || "",
          project_raw: detail.project_raw || "-",
          provider: turn.provider || "",
          estimated: Boolean(turn.estimated),
          priced: turn.priced !== false,
        });
      }
    }
  };
}
