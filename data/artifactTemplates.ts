export type TemplateCategory = 'dashboards' | 'data-tools' | 'productivity' | 'finance';

export interface ArtifactTemplate {
  id: string;
  title: string;
  category: TemplateCategory;
  categoryLabel: string;
  fileName: string;
  summary: string;
  followUpHint: string;
  html: string;
}

export const TEMPLATE_CATEGORIES: { id: 'all' | TemplateCategory; label: string }[] = [
  { id: 'all', label: 'All templates' },
  { id: 'dashboards', label: 'Dashboards' },
  { id: 'data-tools', label: 'Data tools' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'finance', label: 'Finance' },
];

const KPI_DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KPI & Revenue Pulse Dashboard</title>
  <style>
    :root {
      --bg: #f6f7f9;
      --surface: #ffffff;
      --border: #e4e7ec;
      --text: #111827;
      --muted: #6b7280;
      --accent: #059669;
      --accent-soft: rgba(5, 150, 105, 0.12);
      --danger: #dc2626;
      --bar-muted: #e5e7eb;
    }
    html.dark {
      --bg: #0b0c0f;
      --surface: #13151a;
      --border: rgba(255, 255, 255, 0.1);
      --text: #f3f4f6;
      --muted: #9ca3af;
      --accent: #34d399;
      --accent-soft: rgba(52, 211, 153, 0.14);
      --danger: #f87171;
      --bar-muted: #262932;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", sans-serif;
      background: var(--bg);
      color: var(--text);
      padding: 20px;
      line-height: 1.5;
    }
    .wrap { max-width: 1080px; margin: 0 auto; display: grid; gap: 16px; }
    .topbar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
      padding-bottom: 14px; border-bottom: 1px solid var(--border);
    }
    h1 { font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
    .sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    select, input[type="search"], button, label.btn {
      font: inherit; font-size: 12px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); padding: 7px 11px; cursor: pointer;
    }
    button.primary {
      background: var(--text); color: var(--bg); border-color: transparent; font-weight: 600;
    }
    button:hover, label.btn:hover { opacity: 0.9; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
    .card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px;
    }
    .kpi-label { font-size: 12px; color: var(--muted); font-weight: 500; }
    .kpi-val {
      font-size: 24px; font-weight: 700; margin-top: 6px;
      font-variant-numeric: tabular-nums; letter-spacing: -0.02em;
    }
    .kpi-delta { font-size: 12px; margin-top: 4px; font-variant-numeric: tabular-nums; color: var(--accent); }
    .kpi-delta.neg { color: var(--danger); }
    .chart-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 12px; gap: 12px; }
    .chart-title { font-size: 14px; font-weight: 600; }
    .chart-note { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
    svg.chart { width: 100%; height: 200px; display: block; overflow: visible; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 9px 10px; border-bottom: 1px solid var(--border); text-align: left; white-space: nowrap; }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); user-select: none; }
    th button.sort-btn { border: 0; background: transparent; color: inherit; font: inherit; text-transform: inherit; letter-spacing: inherit; padding: 0; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
    th button.sort-btn:focus-visible, label.btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    tr:last-child td { border-bottom: 0; }
    .search-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
    input[type="search"] { min-width: 220px; cursor: text; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div>
        <h1>Revenue & Account Pulse</h1>
        <p class="sub" id="datasetMeta">Sample Q4 dataset · Click any column header to sort or import your own CSV/JSON</p>
      </div>
      <div class="controls">
        <select id="regionFilter" aria-label="Filter region">
          <option value="ALL">All Regions</option>
          <option value="North America">North America</option>
          <option value="EMEA">EMEA</option>
          <option value="APAC">APAC</option>
        </select>
        <label class="btn" for="fileInput" role="button" tabindex="0" data-file-trigger="fileInput">
          Import CSV/JSON
          <input id="fileInput" type="file" accept=".csv,.json" hidden />
        </label>
        <button id="exportBtn" class="primary" type="button">Export CSV</button>
        <button id="themeBtn" type="button" aria-label="Toggle theme">Theme</button>
      </div>
    </header>

    <section class="kpis" id="kpiGrid"></section>

    <section class="card">
      <div class="chart-head">
        <span class="chart-title">Monthly Recurring Revenue Trend</span>
        <span class="chart-note" id="chartHoverNote">Hover any month to inspect</span>
      </div>
      <svg id="trendChart" class="chart" viewBox="0 0 760 200" role="img" aria-label="Monthly revenue trend chart"></svg>
    </section>

    <section class="card">
      <div class="search-row">
        <span class="chart-title">Account Breakdown</span>
        <input id="searchInput" type="search" placeholder="Filter account or plan..." aria-label="Filter accounts" />
      </div>
      <div class="table-wrap" role="region" aria-label="Scrollable account breakdown table" tabindex="0">
        <table>
          <caption class="sr-only">Account breakdown metrics (click column headers to sort)</caption>
          <thead>
            <tr>
              <th scope="col" aria-sort="none"><button type="button" class="sort-btn" data-key="account">Account</button></th>
              <th scope="col" aria-sort="none"><button type="button" class="sort-btn" data-key="region">Region</button></th>
              <th scope="col" aria-sort="none"><button type="button" class="sort-btn" data-key="plan">Plan</button></th>
              <th scope="col" class="num" aria-sort="descending"><button type="button" class="sort-btn" data-key="mrr">MRR ($)</button></th>
              <th scope="col" class="num" aria-sort="none"><button type="button" class="sort-btn" data-key="growth">MoM %</button></th>
              <th scope="col" class="num" aria-sort="none"><button type="button" class="sort-btn" data-key="nrr">NRR %</button></th>
            </tr>
          </thead>
          <tbody id="tableBody"></tbody>
        </table>
      </div>
    </section>
  </div>

  <script>
    const sampleRows = [
      { account: "Northstar Logistics", region: "North America", plan: "Enterprise", mrr: 14800, growth: 8.4, nrr: 118 },
      { account: "Kestrel BioLabs", region: "EMEA", plan: "Growth", mrr: 6200, growth: 5.1, nrr: 109 },
      { account: "Pacific Harbor Freight", region: "APAC", plan: "Enterprise", mrr: 12400, growth: 11.2, nrr: 124 },
      { account: "Solstice Retail Co.", region: "North America", plan: "Pro", mrr: 3900, growth: -2.4, nrr: 96 },
      { account: "Vanguard Robotics", region: "EMEA", plan: "Enterprise", mrr: 18500, growth: 14.0, nrr: 131 },
      { account: "Banyan Cloud Ops", region: "APAC", plan: "Growth", mrr: 5400, growth: 6.7, nrr: 112 },
      { account: "Redwood Health", region: "North America", plan: "Growth", mrr: 7800, growth: 4.5, nrr: 106 },
      { account: "Fjord Energy Systems", region: "EMEA", plan: "Pro", mrr: 3100, growth: -1.2, nrr: 98 }
    ];
    let rows = [...sampleRows];
    let sortKey = "mrr";
    let sortDir = -1;

    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      document.documentElement.classList.add("dark");
    }

    document.getElementById("themeBtn").addEventListener("click", () => {
      document.documentElement.classList.toggle("dark");
    });

    function parseCsvText(text) {
      const lines = text.trim().split(/\\r?\\n/).filter(Boolean);
      if (lines.length < 2) return [];
      const headers = lines[0].split(",").map(h => h.trim().toLowerCase());
      return lines.slice(1).map((line, i) => {
        const cols = line.split(",").map(c => c.trim());
        const obj = {};
        headers.forEach((h, idx) => { obj[h] = cols[idx] || ""; });
        return {
          account: obj.account || obj.name || ("Row " + (i + 1)),
          region: obj.region || "North America",
          plan: obj.plan || obj.tier || "Standard",
          mrr: Number(obj.mrr || obj.revenue || obj.amount || 0) || 0,
          growth: Number(obj.growth || obj.mom || 0) || 0,
          nrr: Number(obj.nrr || 100) || 100
        };
      });
    }

    document.getElementById("fileInput").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const content = String(reader.result || "");
          let parsed = [];
          if (file.name.toLowerCase().endsWith(".json")) {
            const raw = JSON.parse(content);
            const arr = Array.isArray(raw) ? raw : (raw.rows || raw.data || []);
            parsed = arr.map((r, i) => ({
              account: String(r.account || r.name || ("Account " + (i + 1))),
              region: String(r.region || "North America"),
              plan: String(r.plan || "Pro"),
              mrr: Number(r.mrr || r.revenue || 0) || 0,
              growth: Number(r.growth || 0) || 0,
              nrr: Number(r.nrr || 100) || 100
            }));
          } else {
            parsed = parseCsvText(content);
          }
          if (parsed.length > 0) {
            rows = parsed;
            document.getElementById("datasetMeta").textContent = "Loaded " + parsed.length + " rows from " + file.name;
            render();
          }
        } catch (err) {
          const meta = document.getElementById("datasetMeta");
          if (meta) meta.textContent = "Could not parse file: " + err.message;
        }
      };
      reader.readAsText(file);
    });

    function getFiltered() {
      const region = document.getElementById("regionFilter").value;
      const q = document.getElementById("searchInput").value.trim().toLowerCase();
      return rows
        .filter(r => region === "ALL" || r.region === region)
        .filter(r => !q || (r.account + " " + r.plan + " " + r.region).toLowerCase().includes(q))
        .sort((a, b) => {
          const va = a[sortKey], vb = b[sortKey];
          if (typeof va === "number" && typeof vb === "number") return (va - vb) * sortDir;
          return String(va).localeCompare(String(vb)) * sortDir;
        });
    }

    function render() {
      const filtered = getFiltered();
      const totalMrr = filtered.reduce((s, r) => s + r.mrr, 0);
      const avgGrowth = filtered.length ? filtered.reduce((s, r) => s + r.growth, 0) / filtered.length : 0;
      const avgNrr = filtered.length ? filtered.reduce((s, r) => s + r.nrr, 0) / filtered.length : 0;
      const arpa = filtered.length ? totalMrr / filtered.length : 0;

      const kpis = [
        { label: "Total MRR", val: "$" + totalMrr.toLocaleString(), delta: (avgGrowth >= 0 ? "+" : "") + avgGrowth.toFixed(1) + "% avg MoM", neg: avgGrowth < 0 },
        { label: "Annualized Run Rate", val: "$" + (totalMrr * 12).toLocaleString(), delta: filtered.length + " active accounts", neg: false },
        { label: "Net Revenue Retention", val: avgNrr.toFixed(1) + "%", delta: avgNrr >= 100 ? "Net expansion" : "Net contraction", neg: avgNrr < 100 },
        { label: "Avg Revenue / Account", val: "$" + Math.round(arpa).toLocaleString(), delta: "Monthly contract value", neg: false }
      ];
      document.getElementById("kpiGrid").innerHTML = kpis.map(k =>
        '<div class="card"><div class="kpi-label">' + k.label + '</div><div class="kpi-val">' + k.val + '</div><div class="kpi-delta ' + (k.neg ? 'neg' : '') + '">' + k.delta + '</div></div>'
      ).join("");

      const months = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const factors = [0.76, 0.81, 0.85, 0.90, 0.95, 1.0];
      const series = months.map((m, idx) => ({
        label: m,
        value: Math.round(totalMrr * factors[idx])
      }));
      const maxVal = Math.max(1, ...series.map(s => s.value));
      const chart = document.getElementById("trendChart");
      const barW = 72;
      const gap = 46;
      const baseLine = 165;
      chart.innerHTML = series.map((pt, i) => {
        const x = 42 + i * (barW + gap);
        const h = Math.max(8, Math.round((pt.value / maxVal) * 130));
        const y = baseLine - h;
        return '<g class="bar-g" data-label="' + pt.label + '" data-val="' + pt.value + '">' +
          '<rect x="' + x + '" y="' + y + '" width="' + barW + '" height="' + h + '" rx="6" fill="var(--accent)" opacity="0.88" />' +
          '<text x="' + (x + barW / 2) + '" y="' + (baseLine + 18) + '" text-anchor="middle" fill="var(--muted)" font-size="11">' + pt.label + '</text>' +
          '<text x="' + (x + barW / 2) + '" y="' + (y - 6) + '" text-anchor="middle" fill="var(--text)" font-size="11" font-family="ui-monospace, monospace">$' + Math.round(pt.value / 1000) + 'k</text>' +
        '</g>';
      }).join("");

      chart.querySelectorAll(".bar-g").forEach(el => {
        el.addEventListener("mouseenter", () => {
          const lbl = el.getAttribute("data-label");
          const val = Number(el.getAttribute("data-val") || 0);
          document.getElementById("chartHoverNote").textContent = lbl + ": $" + val.toLocaleString() + " MRR";
        });
      });

      document.getElementById("tableBody").innerHTML = filtered.map(r =>
        '<tr>' +
          '<td><strong>' + r.account + '</strong></td>' +
          '<td>' + r.region + '</td>' +
          '<td>' + r.plan + '</td>' +
          '<td class="num">$' + r.mrr.toLocaleString() + '</td>' +
          '<td class="num" style="color:' + (r.growth >= 0 ? 'var(--accent)' : 'var(--danger)') + '">' + (r.growth >= 0 ? '+' : '') + r.growth.toFixed(1) + '%</td>' +
          '<td class="num">' + r.nrr + '%</td>' +
        '</tr>'
      ).join("") || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:20px;">No matching accounts</td></tr>';
      document.querySelectorAll("th[scope='col']").forEach(th => {
        const btn = th.querySelector("button[data-key]");
        if (!btn) return;
        const key = btn.getAttribute("data-key");
        th.setAttribute("aria-sort", key === sortKey ? (sortDir === 1 ? "ascending" : "descending") : "none");
      });
    }

    document.querySelectorAll("button[data-key]").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-key");
        if (sortKey === key) sortDir *= -1;
        else { sortKey = key; sortDir = key === "account" || key === "region" || key === "plan" ? 1 : -1; }
        render();
      });
    });

    document.querySelectorAll("[data-file-trigger]").forEach(lbl => {
      lbl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const input = document.getElementById(lbl.getAttribute("data-file-trigger"));
          if (input) input.click();
        }
      });
    });

    document.getElementById("regionFilter").addEventListener("change", render);
    document.getElementById("searchInput").addEventListener("input", render);
    document.getElementById("exportBtn").addEventListener("click", () => {
      const filtered = getFiltered();
      const csv = ["account,region,plan,mrr,growth,nrr", ...filtered.map(r => [r.account, r.region, r.plan, r.mrr, r.growth, r.nrr].join(","))].join("\\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "kpi-revenue-export.csv";
      a.click();
    });

    render();
  </script>
</body>
</html>`;

const JSON_EXPLORER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>JSON Explorer & CSV Converter</title>
  <style>
    :root {
      --bg: #f6f7f9; --surface: #ffffff; --border: #e4e7ec; --text: #111827; --muted: #6b7280;
      --accent: #059669; --code-bg: #f9fafb; --error: #dc2626;
    }
    html.dark {
      --bg: #0b0c0f; --surface: #13151a; --border: rgba(255,255,255,0.1); --text: #f3f4f6;
      --muted: #9ca3af; --accent: #34d399; --code-bg: #0e1014; --error: #f87171;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", sans-serif;
      background: var(--bg); color: var(--text); padding: 18px; line-height: 1.5;
    }
    .wrap { max-width: 1120px; margin: 0 auto; display: grid; gap: 14px; }
    .topbar {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
      padding-bottom: 12px; border-bottom: 1px solid var(--border);
    }
    h1 { font-size: 17px; font-weight: 700; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; }
    button, label.btn, input[type="search"] {
      font: inherit; font-size: 12px; padding: 6px 11px; border-radius: 8px;
      border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer;
    }
    button.primary { background: var(--text); color: var(--bg); border-color: transparent; font-weight: 600; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } }
    .panel {
      background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
      display: flex; flex-direction: column; min-height: 440px; overflow: hidden;
    }
    .panel-head {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      padding: 10px 14px; border-bottom: 1px solid var(--border); font-size: 12px; font-weight: 600;
    }
    textarea {
      flex: 1; width: 100%; border: 0; outline: none; resize: none; padding: 14px;
      background: var(--code-bg); color: var(--text);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; line-height: 1.55;
    }
    .tree {
      flex: 1; overflow: auto; padding: 12px 14px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12.5px; line-height: 1.6;
    }
    .node { margin-left: 14px; }
    .key { color: var(--accent); font-weight: 600; }
    .meta { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .err { color: var(--error); font-size: 12px; padding: 10px 14px; }
    details summary { cursor: pointer; user-select: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div>
        <h1>JSON Explorer &amp; Formatter</h1>
        <span class="meta" id="stats">Ready · Paste JSON or upload a .json file</span>
      </div>
      <div class="actions">
        <label class="btn" for="fileInput" role="button" tabindex="0" data-file-trigger="fileInput">Upload JSON<input id="fileInput" type="file" accept=".json,application/json" hidden /></label>
        <button id="formatBtn" type="button">Prettify</button>
        <button id="minifyBtn" type="button">Minify</button>
        <button id="downloadJsonBtn" type="button">Download JSON</button>
        <button id="exportCsvBtn" class="primary" type="button">Export Array as CSV</button>
        <button id="themeBtn" type="button">Theme</button>
      </div>
    </header>

    <div class="grid">
      <div class="panel">
        <div class="panel-head">
          <span>Raw JSON Input</span>
          <button id="sampleBtn" type="button">Reset sample</button>
        </div>
        <textarea id="rawInput" spellcheck="false" aria-label="Raw JSON input" aria-describedby="errorBox"></textarea>
        <div id="errorBox" class="err" role="alert" aria-live="assertive" hidden></div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <span>Structured Tree Inspector</span>
          <input id="searchInput" type="search" placeholder="Search keys/values..." style="cursor:text" aria-label="Search JSON tree" />
        </div>
        <div id="treeOutput" class="tree"></div>
      </div>
    </div>
  </div>

  <script>
    const SAMPLE = {
      workspace: "WesAI Codex",
      updatedAt: "2026-12-25T10:30:00Z",
      endpoints: [
        { name: "streamChat", method: "POST", latencyMs: 142, status: "healthy" },
        { name: "extractMemory", method: "POST", latencyMs: 215, status: "healthy" },
        { name: "generateTitle", method: "POST", latencyMs: 118, status: "healthy" }
      ],
      settings: { autoOpenHtmlTools: true, memorySuggestions: true, maxTokens: 8192 }
    };
    const input = document.getElementById("rawInput");
    const tree = document.getElementById("treeOutput");
    const errorBox = document.getElementById("errorBox");
    const stats = document.getElementById("stats");

    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      document.documentElement.classList.add("dark");
    }
    document.getElementById("themeBtn").addEventListener("click", () => document.documentElement.classList.toggle("dark"));

    let parsedData = SAMPLE;

    function esc(s) {
      return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    function renderValue(val, key, query, depth) {
      const label = key !== null ? '<span class="key">' + esc(key) + '</span>: ' : '';
      if (val === null || typeof val !== "object") {
        const text = JSON.stringify(val);
        if (query && !(String(key || "") + " " + text).toLowerCase().includes(query)) return "";
        return '<div>' + label + '<span>' + esc(text) + '</span></div>';
      }
      const isArr = Array.isArray(val);
      const entries = Object.entries(val);
      const childrenHtml = entries.map(([k, v]) => renderValue(v, isArr ? "[" + k + "]" : k, query, depth + 1)).filter(Boolean).join("");
      if (query && !childrenHtml && !String(key || "").toLowerCase().includes(query)) return "";
      const summary = label + '<span class="meta">' + (isArr ? "Array(" + entries.length + ")" : "Object{" + entries.length + "}") + '</span>';
      return '<details ' + (depth < 2 || query ? 'open' : '') + '><summary>' + summary + '</summary><div class="node">' + (childrenHtml || '<span class="meta">(empty)</span>') + '</div></details>';
    }

    function updateTree() {
      const query = document.getElementById("searchInput").value.trim().toLowerCase();
      try {
        parsedData = JSON.parse(input.value);
        errorBox.hidden = true;
        input.setAttribute("aria-invalid", "false");
        const sizeKb = (new Blob([input.value]).size / 1024).toFixed(1);
        stats.textContent = "Valid JSON · " + sizeKb + " KB";
        tree.innerHTML = renderValue(parsedData, null, query, 0) || '<span class="meta">No matching keys or values</span>';
      } catch (err) {
        errorBox.hidden = false;
        input.setAttribute("aria-invalid", "true");
        errorBox.textContent = "Parse error: " + err.message;
        stats.textContent = "Invalid JSON";
      }
    }

    document.getElementById("fileInput").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { input.value = String(r.result || ""); updateTree(); };
      r.readAsText(f);
    });
    document.querySelectorAll("[data-file-trigger]").forEach(lbl => {
      lbl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const el = document.getElementById(lbl.getAttribute("data-file-trigger"));
          if (el) el.click();
        }
      });
    });
    document.getElementById("formatBtn").addEventListener("click", () => {
      try { input.value = JSON.stringify(JSON.parse(input.value), null, 2); updateTree(); } catch {}
    });
    document.getElementById("minifyBtn").addEventListener("click", () => {
      try { input.value = JSON.stringify(JSON.parse(input.value)); updateTree(); } catch {}
    });
    document.getElementById("sampleBtn").addEventListener("click", () => {
      input.value = JSON.stringify(SAMPLE, null, 2); updateTree();
    });
    document.getElementById("downloadJsonBtn").addEventListener("click", () => {
      const blob = new Blob([input.value], { type: "application/json;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "formatted.json"; a.click();
    });
    document.getElementById("exportCsvBtn").addEventListener("click", () => {
      let arr = Array.isArray(parsedData) ? parsedData : Object.values(parsedData || {}).find(v => Array.isArray(v) && v.length && typeof v[0] === "object");
      if (!arr || !arr.length) {
        errorBox.hidden = false;
        errorBox.textContent = "No array of objects found to export as CSV.";
        stats.textContent = "CSV export unavailable";
        return;
      }
      const headers = Array.from(new Set(arr.flatMap(item => Object.keys(item || {}))));
      const lines = [headers.join(","), ...arr.map(item => headers.map(h => JSON.stringify(item[h] ?? "")).join(","))];
      const blob = new Blob([lines.join("\\n")], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "json-export.csv"; a.click();
    });

    input.addEventListener("input", updateTree);
    document.getElementById("searchInput").addEventListener("input", updateTree);
    input.value = JSON.stringify(SAMPLE, null, 2);
    updateTree();
  </script>
</body>
</html>`;

const CSV_CLEANER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CSV & Sheets Cleaner</title>
  <style>
    :root { --bg: #f6f7f9; --surface: #ffffff; --border: #e4e7ec; --text: #111827; --muted: #6b7280; --accent: #059669; }
    html.dark { --bg: #0b0c0f; --surface: #13151a; --border: rgba(255,255,255,0.1); --text: #f3f4f6; --muted: #9ca3af; --accent: #34d399; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", sans-serif; background: var(--bg); color: var(--text); padding: 18px; }
    .wrap { max-width: 1080px; margin: 0 auto; display: grid; gap: 14px; }
    .topbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
    h1 { font-size: 17px; font-weight: 700; }
    .meta { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button, label.btn, input[type="search"], select {
      font: inherit; font-size: 12px; padding: 6px 11px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); cursor: pointer;
    }
    button.primary { background: var(--text); color: var(--bg); border-color: transparent; font-weight: 600; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
    textarea {
      width: 100%; height: 110px; border: 1px solid var(--border); border-radius: 8px; padding: 10px;
      background: var(--bg); color: var(--text); font-family: ui-monospace, monospace; font-size: 12px; resize: vertical;
    }
    .table-wrap { overflow-x: auto; max-height: 330px; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    label.btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid var(--border); text-align: left; white-space: nowrap; font-variant-numeric: tabular-nums; }
    th { position: sticky; top: 0; background: var(--surface); font-size: 11px; text-transform: uppercase; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div>
        <h1>CSV / Google Sheets Cleaner</h1>
        <span class="meta" id="rowMeta">0 rows</span>
      </div>
      <div class="bar">
        <label class="btn" for="fileInput" role="button" tabindex="0" data-file-trigger="fileInput">Upload CSV<input id="fileInput" type="file" accept=".csv,.tsv,.txt" hidden /></label>
        <button id="trimBtn" type="button">Trim Spaces</button>
        <button id="dedupeBtn" type="button">Remove Duplicates</button>
        <button id="exportBtn" class="primary" type="button">Download Clean CSV</button>
        <button id="themeBtn" type="button">Theme</button>
      </div>
    </header>

    <section class="card">
      <div class="bar" style="justify-content:space-between;margin-bottom:8px;">
        <strong style="font-size:13px;">Paste CSV or TSV directly from Google Sheets</strong>
        <button id="sampleBtn" type="button">Load Sample Data</button>
      </div>
      <textarea id="csvInput" aria-label="Paste CSV input"></textarea>
    </section>

    <section class="card">
      <div class="bar" style="justify-content:space-between;margin-bottom:10px;">
        <strong style="font-size:13px;">Normalized Table Preview</strong>
        <input id="searchInput" type="search" placeholder="Filter rows..." style="cursor:text" aria-label="Filter table rows" />
      </div>
      <div class="table-wrap" role="region" aria-label="Scrollable normalized table preview" tabindex="0">
        <table>
          <caption class="sr-only">Normalized CSV table preview</caption>
          <thead id="thead"></thead>
          <tbody id="tbody"></tbody>
        </table>
      </div>
    </section>
  </div>

  <script>
    const SAMPLE = "Name,Department,Email,Monthly_Budget\\n  Alice Tan , Engineering , alice@example.com , 4200\\nBob Reyes, Operations, bob@example.com, 3100\\n  Alice Tan , Engineering , alice@example.com , 4200\\nCara Lim, Product, cara@example.com, 5400\\nDanilo Cruz, Growth, dan@example.com, 2850";
    const csvInput = document.getElementById("csvInput");
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.classList.add("dark");
    document.getElementById("themeBtn").addEventListener("click", () => document.documentElement.classList.toggle("dark"));

    function parseRows(raw) {
      const lines = raw.trim().split(/\\r?\\n/).filter(Boolean);
      if (!lines.length) return [];
      const delim = lines[0].includes("\\t") && !lines[0].includes(",") ? "\\t" : ",";
      return lines.map(line => line.split(delim));
    }

    function render() {
      const q = document.getElementById("searchInput").value.trim().toLowerCase();
      const matrix = parseRows(csvInput.value);
      const headers = matrix[0] || [];
      const body = matrix.slice(1).filter(r => !q || r.join(" ").toLowerCase().includes(q));
      document.getElementById("rowMeta").textContent = headers.length + " columns · " + body.length + " rows";
      document.getElementById("thead").innerHTML = headers.length ? "<tr>" + headers.map(h => "<th scope=\\"col\\">" + h.trim() + "</th>").join("") + "</tr>" : "";
      document.getElementById("tbody").innerHTML = body.length
        ? body.map(r => "<tr>" + headers.map((_, i) => "<td>" + (r[i] ?? "") + "</td>").join("") + "</tr>").join("")
        : '<tr><td colspan="' + Math.max(1, headers.length) + '" style="text-align:center;color:var(--muted);padding:18px;">No rows match this filter</td></tr>';
    }

    document.getElementById("trimBtn").addEventListener("click", () => {
      const matrix = parseRows(csvInput.value).map(row => row.map(c => c.trim().replace(/\\s+/g, " ")));
      csvInput.value = matrix.map(r => r.join(",")).join("\\n");
      render();
    });
    document.getElementById("dedupeBtn").addEventListener("click", () => {
      const matrix = parseRows(csvInput.value);
      if (matrix.length < 2) return;
      const seen = new Set();
      const out = [matrix[0]];
      matrix.slice(1).forEach(r => {
        const key = r.map(c => c.trim().toLowerCase()).join("|");
        if (!seen.has(key)) { seen.add(key); out.push(r); }
      });
      csvInput.value = out.map(r => r.join(",")).join("\\n");
      render();
    });
    document.getElementById("fileInput").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { csvInput.value = String(reader.result || ""); render(); };
      reader.readAsText(f);
    });
    document.querySelectorAll("[data-file-trigger]").forEach(lbl => {
      lbl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const el = document.getElementById(lbl.getAttribute("data-file-trigger"));
          if (el) el.click();
        }
      });
    });
    document.getElementById("exportBtn").addEventListener("click", () => {
      const blob = new Blob([csvInput.value], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "cleaned-sheet.csv"; a.click();
    });
    document.getElementById("sampleBtn").addEventListener("click", () => { csvInput.value = SAMPLE; render(); });
    csvInput.addEventListener("input", render);
    document.getElementById("searchInput").addEventListener("input", render);
    csvInput.value = SAMPLE;
    render();
  </script>
</body>
</html>`;

const API_WORKBENCH_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>API & Webhook Workbench</title>
  <style>
    :root { --bg: #f6f7f9; --surface: #ffffff; --border: #e4e7ec; --text: #111827; --muted: #6b7280; --accent: #059669; }
    html.dark { --bg: #0b0c0f; --surface: #13151a; --border: rgba(255,255,255,0.1); --text: #f3f4f6; --muted: #9ca3af; --accent: #34d399; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", sans-serif; background: var(--bg); color: var(--text); padding: 18px; }
    .wrap { max-width: 1020px; margin: 0 auto; display: grid; gap: 14px; }
    .req-bar { display: flex; gap: 8px; flex-wrap: wrap; }
    select, input, textarea, button {
      font: inherit; font-size: 13px; border-radius: 8px; border: 1px solid var(--border);
      background: var(--surface); color: var(--text); padding: 8px 11px;
    }
    input.url { flex: 1; min-width: 240px; font-family: ui-monospace, monospace; font-size: 12.5px; }
    button.send { background: var(--accent); color: #020202; font-weight: 700; border-color: transparent; cursor: pointer; padding: 8px 18px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
    textarea, pre {
      width: 100%; min-height: 220px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg);
      padding: 10px; font-family: ui-monospace, monospace; font-size: 12px; overflow: auto; white-space: pre-wrap; word-break: break-word;
    }
    .meta { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="row">
      <h1 style="font-size:17px;font-weight:700;">API &amp; Webhook Workbench</h1>
      <div style="display:flex;gap:8px;">
        <button id="copyCurlBtn" type="button" style="cursor:pointer;">Copy cURL</button>
        <button id="themeBtn" type="button" style="cursor:pointer;">Theme</button>
      </div>
    </div>

    <div class="req-bar">
      <select id="method" aria-label="HTTP Method">
        <option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option>
      </select>
      <input id="url" class="url" value="https://jsonplaceholder.typicode.com/todos/1" aria-label="Request URL" />
      <button id="sendBtn" class="send" type="button">Send Request</button>
    </div>

    <div class="grid">
      <div class="card">
        <div class="row">
          <strong style="font-size:13px;">Headers &amp; JSON Body</strong>
          <button id="prettyBtn" type="button" style="font-size:11px;padding:4px 8px;cursor:pointer;">Prettify</button>
        </div>
        <label class="meta" for="headersBox">Headers JSON</label>
        <textarea id="headersBox" style="min-height:80px;">{"Content-Type": "application/json"}</textarea>
        <label class="meta" for="bodyBox">Request Body</label>
        <textarea id="bodyBox" style="min-height:140px;">{\n  "title": "Ship template library",\n  "completed": true\n}</textarea>
      </div>

      <div class="card">
        <div class="row">
          <strong style="font-size:13px;">Response</strong>
          <span class="meta" id="respMeta">Ready</span>
        </div>
        <pre id="respOut">Click "Send Request" to inspect status, timing, and JSON payload.</pre>
      </div>
    </div>
  </div>

  <script>
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.classList.add("dark");
    document.getElementById("themeBtn").addEventListener("click", () => document.documentElement.classList.toggle("dark"));

    document.getElementById("prettyBtn").addEventListener("click", () => {
      try {
        document.getElementById("bodyBox").value = JSON.stringify(JSON.parse(document.getElementById("bodyBox").value), null, 2);
      } catch {}
    });

    document.getElementById("copyCurlBtn").addEventListener("click", () => {
      const m = document.getElementById("method").value;
      const u = document.getElementById("url").value.trim();
      const body = document.getElementById("bodyBox").value.trim();
      const cmd = "curl -X " + m + " '" + u + "'" + (m !== "GET" && body ? " -H 'Content-Type: application/json' -d '" + body.replace(/\\n/g, " ") + "'" : "");
      navigator.clipboard?.writeText(cmd);
      document.getElementById("respMeta").textContent = "Copied cURL";
    });

    document.getElementById("sendBtn").addEventListener("click", async () => {
      const method = document.getElementById("method").value;
      const url = document.getElementById("url").value.trim();
      const meta = document.getElementById("respMeta");
      const out = document.getElementById("respOut");
      meta.textContent = "Sending...";
      const started = performance.now();
      try {
        const headers = JSON.parse(document.getElementById("headersBox").value || "{}");
        const opts = { method, headers };
        if (method !== "GET" && method !== "HEAD") opts.body = document.getElementById("bodyBox").value;
        const res = await fetch(url, opts);
        const ms = Math.round(performance.now() - started);
        const text = await res.text();
        meta.textContent = "HTTP " + res.status + " · " + ms + " ms";
        try { out.textContent = JSON.stringify(JSON.parse(text), null, 2); }
        catch { out.textContent = text || "(empty response)"; }
      } catch (err) {
        meta.textContent = "Network / CORS notice";
        out.textContent = String(err.message || err) + "\\n\\nTip: Sandboxed previews require CORS headers on external APIs.";
      }
    });
  </script>
</body>
</html>`;

const RUNWAY_CALC_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Runway & Unit Economics Calculator</title>
  <style>
    :root { --bg: #f6f7f9; --surface: #ffffff; --border: #e4e7ec; --text: #111827; --muted: #6b7280; --accent: #059669; }
    html.dark { --bg: #0b0c0f; --surface: #13151a; --border: rgba(255,255,255,0.1); --text: #f3f4f6; --muted: #9ca3af; --accent: #34d399; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", sans-serif; background: var(--bg); color: var(--text); padding: 18px; }
    .wrap { max-width: 1020px; margin: 0 auto; display: grid; gap: 14px; }
    .topbar { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
    .grid { display: grid; grid-template-columns: 320px 1fr; gap: 14px; }
    @media (max-width: 780px) { .grid { grid-template-columns: 1fr; } }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
    .field { margin-bottom: 12px; }
    .field label { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); margin-bottom: 4px; font-variant-numeric: tabular-nums; }
    input[type="number"], input[type="range"] { width: 100%; }
    input[type="number"] { padding: 7px 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); color: var(--text); font-family: ui-monospace, monospace; font-size: 13px; }
    .kpis { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid var(--border); border-radius: 10px; padding: 12px; }
    .kpi .lbl { font-size: 11px; color: var(--muted); }
    .kpi .val { font-size: 21px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    button { font: inherit; font-size: 12px; padding: 6px 11px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer; }
    svg { width: 100%; height: 190px; display: block; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <h1 style="font-size:17px;font-weight:700;">Runway &amp; Unit Economics</h1>
      <div style="display:flex;gap:8px;">
        <button id="exportBtn" type="button">Export Projection CSV</button>
        <button id="themeBtn" type="button">Theme</button>
      </div>
    </header>

    <div class="grid">
      <section class="card">
        <fieldset style="border:0;padding:0;margin:0;">
          <legend style="font-size:13px;font-weight:600;margin-bottom:12px;">Financial Assumptions</legend>
          <div class="field"><label for="cash">Cash on Hand ($)</label><input id="cash" type="number" value="480000" step="10000" /></div>
          <div class="field"><label for="burn">Monthly Operating Cost ($)</label><input id="burn" type="number" value="38000" step="1000" /></div>
          <div class="field"><label for="mrr">Current MRR ($)</label><input id="mrr" type="number" value="18500" step="500" /></div>
          <div class="field"><label for="growth">Monthly Revenue Growth (%) <span id="growthLbl">9%</span></label><input id="growth" type="range" min="0" max="25" value="9" /></div>
          <div class="field"><label for="margin">Gross Margin (%) <span id="marginLbl">82%</span></label><input id="margin" type="range" min="30" max="98" value="82" /></div>
          <div class="field"><label for="cac">Customer Acquisition Cost ($)</label><input id="cac" type="number" value="650" step="50" /></div>
          <div class="field"><label for="churn">Monthly Churn (%)</label><input id="churn" type="number" value="2.5" step="0.5" min="0.2" /></div>
        </fieldset>
      </section>

      <section class="card">
        <div class="kpis" id="kpiGrid"></div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">18-Month Cash Balance Projection</div>
        <svg id="curve" viewBox="0 0 600 190"></svg>
      </section>
    </div>
  </div>

  <script>
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.classList.add("dark");
    document.getElementById("themeBtn").addEventListener("click", () => document.documentElement.classList.toggle("dark"));

    let lastSeries = [];
    function compute() {
      const cash0 = Number(document.getElementById("cash").value) || 0;
      const burn = Number(document.getElementById("burn").value) || 0;
      const mrr0 = Number(document.getElementById("mrr").value) || 0;
      const g = (Number(document.getElementById("growth").value) || 0) / 100;
      const gm = (Number(document.getElementById("margin").value) || 80) / 100;
      const cac = Number(document.getElementById("cac").value) || 1;
      const churn = Math.max(0.1, Number(document.getElementById("churn").value) || 2) / 100;

      document.getElementById("growthLbl").textContent = Math.round(g * 100) + "%";
      document.getElementById("marginLbl").textContent = Math.round(gm * 100) + "%";

      let cash = cash0, mrr = mrr0, runway = 0, profitable = false;
      const series = [];
      for (let m = 0; m <= 18; m++) {
        series.push({ month: m, cash: Math.max(0, Math.round(cash)), mrr: Math.round(mrr) });
        const net = (mrr * gm) - burn;
        if (net >= 0 && m > 0) profitable = true;
        if (cash > 0) {
          cash += net;
          if (cash > 0) runway = m + 1;
        }
        mrr = mrr * (1 + g);
      }
      lastSeries = series;
      const arpa = 290;
      const ltv = Math.round((arpa * gm) / churn);
      const ltvCac = (ltv / Math.max(1, cac)).toFixed(1);
      const payback = Math.ceil(cac / Math.max(1, arpa * gm));

      document.getElementById("kpiGrid").innerHTML = [
        { lbl: "Estimated Runway", val: profitable ? "Cash-flow positive" : (runway >= 18 ? "18+ months" : runway + " months") },
        { lbl: "Break-Even MRR Target", val: "$" + Math.round(burn / Math.max(0.1, gm)).toLocaleString() },
        { lbl: "LTV : CAC Ratio", val: ltvCac + "x ($" + ltv.toLocaleString() + " LTV)" },
        { lbl: "CAC Payback Period", val: payback + " months" }
      ].map(k => '<div class="kpi"><div class="lbl">' + k.lbl + '</div><div class="val">' + k.val + '</div></div>').join("");

      const maxCash = Math.max(1, ...series.map(s => s.cash));
      const pts = series.map((s, i) => {
        const x = 20 + (i / 18) * 560;
        const y = 160 - (s.cash / maxCash) * 135;
        return x.toFixed(1) + "," + y.toFixed(1);
      }).join(" ");
      document.getElementById("curve").innerHTML =
        '<polyline fill="none" stroke="var(--accent)" stroke-width="2.5" points="' + pts + '" />' +
        series.filter((_, i) => i % 3 === 0).map(s => {
          const x = 20 + (s.month / 18) * 560;
          return '<text x="' + x + '" y="182" text-anchor="middle" fill="var(--muted)" font-size="11">M' + s.month + '</text>';
        }).join("");
    }

    document.querySelectorAll("input").forEach(el => el.addEventListener("input", compute));
    document.getElementById("exportBtn").addEventListener("click", () => {
      const csv = ["month,cash_balance,projected_mrr", ...lastSeries.map(s => [s.month, s.cash, s.mrr].join(","))].join("\\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "runway-projection.csv"; a.click();
    });
    compute();
  </script>
</body>
</html>`;

const SPRINT_PLANNER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sprint Scope & Release Checklist</title>
  <style>
    :root { --bg: #f6f7f9; --surface: #ffffff; --border: #e4e7ec; --text: #111827; --muted: #6b7280; --accent: #059669; }
    html.dark { --bg: #0b0c0f; --surface: #13151a; --border: rgba(255,255,255,0.1); --text: #f3f4f6; --muted: #9ca3af; --accent: #34d399; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Plus Jakarta Sans", "Segoe UI", sans-serif; background: var(--bg); color: var(--text); padding: 18px; }
    .wrap { max-width: 900px; margin: 0 auto; display: grid; gap: 14px; }
    .topbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--border); }
    .meta { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
    form.add { display: flex; flex-wrap: wrap; gap: 8px; }
    input, select, button { font: inherit; font-size: 13px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text); padding: 7px 11px; }
    input.title { flex: 1; min-width: 200px; }
    button.primary { background: var(--text); color: var(--bg); border-color: transparent; font-weight: 600; cursor: pointer; }
    button { cursor: pointer; }
    .task-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0; border-bottom: 1px solid var(--border); }
    .task-row:last-child { border-bottom: 0; }
    .task-title { font-size: 13.5px; font-weight: 500; }
    .task-title.done { text-decoration: line-through; color: var(--muted); }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div>
        <h1 style="font-size:17px;font-weight:700;">Sprint Scope &amp; Release Checklist</h1>
        <span class="meta" id="progressMeta">0 / 0 completed</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <select id="statusFilter" aria-label="Filter status">
          <option value="all">All items</option>
          <option value="todo">Todo</option>
          <option value="in-progress">In Progress</option>
          <option value="done">Done</option>
        </select>
        <button id="exportBtn" type="button">Export Markdown</button>
        <button id="themeBtn" type="button">Theme</button>
      </div>
    </header>

    <section class="card">
      <form class="add" id="addForm">
        <label for="newTitle" class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);">Task title (required)</label>
        <input id="newTitle" class="title" placeholder="Add sprint task or launch item... *" required aria-required="true" />
        <select id="newPriority" aria-label="Priority">
          <option value="P0">P0</option>
          <option value="P1" selected>P1</option>
          <option value="P2">P2</option>
        </select>
        <select id="newPts" aria-label="Points">
          <option value="1">1 pt</option>
          <option value="2" selected>2 pts</option>
          <option value="3">3 pts</option>
          <option value="5">5 pts</option>
        </select>
        <button class="primary" type="submit">Add task</button>
      </form>
    </section>

    <section class="card" id="taskList"></section>
  </div>

  <script>
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.classList.add("dark");
    document.getElementById("themeBtn").addEventListener("click", () => document.documentElement.classList.toggle("dark"));

    let tasks = [
      { id: 1, title: "Verify template library modal accessibility", priority: "P0", pts: 2, status: "done" },
      { id: 2, title: "Test CSV export inside sandboxed HTML preview", priority: "P0", pts: 2, status: "in-progress" },
      { id: 3, title: "Review post-chat memory suggestions threshold", priority: "P1", pts: 3, status: "todo" },
      { id: 4, title: "Ship production build to Render", priority: "P1", pts: 1, status: "todo" }
    ];

    function render() {
      const filter = document.getElementById("statusFilter").value;
      const donePts = tasks.filter(t => t.status === "done").reduce((s, t) => s + t.pts, 0);
      const totalPts = tasks.reduce((s, t) => s + t.pts, 0);
      document.getElementById("progressMeta").textContent = donePts + " / " + totalPts + " pts completed · " + tasks.length + " tasks";

      const visible = tasks.filter(t => filter === "all" || t.status === filter);
      document.getElementById("taskList").innerHTML = visible.map(t =>
        '<div class="task-row">' +
          '<div style="min-width:0;flex:1;">' +
            '<div class="task-title ' + (t.status === "done" ? "done" : "") + '">' + t.title + '</div>' +
            '<div class="meta">' + t.priority + ' · ' + t.pts + ' pts</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;align-items:center;">' +
            '<select data-id="' + t.id + '" class="status-sel" aria-label="Status for ' + t.title.replace(/"/g, '&quot;') + '">' +
              '<option value="todo" ' + (t.status === "todo" ? "selected" : "") + '>Todo</option>' +
              '<option value="in-progress" ' + (t.status === "in-progress" ? "selected" : "") + '>In Progress</option>' +
              '<option value="done" ' + (t.status === "done" ? "selected" : "") + '>Done</option>' +
            '</select>' +
            '<button type="button" data-del="' + t.id + '">Remove</button>' +
          '</div>' +
        '</div>'
      ).join("") || '<div class="meta" style="text-align:center;padding:18px;">No tasks match this filter</div>';

      document.querySelectorAll(".status-sel").forEach(sel => {
        sel.addEventListener("change", () => {
          const id = Number(sel.getAttribute("data-id"));
          tasks = tasks.map(t => t.id === id ? { ...t, status: sel.value } : t);
          render();
        });
      });
      document.querySelectorAll("[data-del]").forEach(btn => {
        btn.addEventListener("click", () => {
          const id = Number(btn.getAttribute("data-del"));
          tasks = tasks.filter(t => t.id !== id);
          render();
        });
      });
    }

    document.getElementById("addForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const title = document.getElementById("newTitle").value.trim();
      if (!title) return;
      tasks.unshift({
        id: Date.now(),
        title,
        priority: document.getElementById("newPriority").value,
        pts: Number(document.getElementById("newPts").value) || 2,
        status: "todo"
      });
      document.getElementById("newTitle").value = "";
      render();
    });
    document.getElementById("statusFilter").addEventListener("change", render);
    document.getElementById("exportBtn").addEventListener("click", () => {
      const md = "# Sprint Checklist\\n\\n" + tasks.map(t => "- [" + (t.status === "done" ? "x" : " ") + "] (" + t.priority + ", " + t.pts + " pts) " + t.title).join("\\n");
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "sprint-checklist.md"; a.click();
    });
    render();
  </script>
</body>
</html>`;

export const ARTIFACT_TEMPLATES: ArtifactTemplate[] = [
  {
    id: 'kpi-revenue-dashboard',
    title: 'KPI & Revenue Pulse Dashboard',
    category: 'dashboards',
    categoryLabel: 'Dashboards',
    fileName: 'kpi-revenue-dashboard.html',
    summary:
      'Interactive SaaS metrics dashboard with region filters, SVG revenue trend chart, sortable account table, CSV/JSON upload, and CSV export.',
    followUpHint: 'Customize metrics, swap columns, or import your own CSV/JSON export right in the preview.',
    html: KPI_DASHBOARD_HTML,
  },
  {
    id: 'json-explorer',
    title: 'JSON Explorer & CSV Converter',
    category: 'data-tools',
    categoryLabel: 'Data tools',
    fileName: 'json-explorer.html',
    summary:
      'Inspect nested JSON payloads in a searchable collapsible tree, prettify or minify raw text, upload .json files, and export arrays as CSV.',
    followUpHint: 'Paste any API response or drag in a local JSON file to filter keys or convert to CSV.',
    html: JSON_EXPLORER_HTML,
  },
  {
    id: 'csv-cleaner-pivot',
    title: 'CSV & Google Sheets Cleaner',
    category: 'data-tools',
    categoryLabel: 'Data tools',
    fileName: 'csv-cleaner-pivot.html',
    summary:
      'Paste rows straight from Google Sheets or upload a CSV to trim whitespace, deduplicate records, search rows, and download a clean CSV.',
    followUpHint: 'Ask WesAI to add custom column transforms, validation rules, or grouping logic.',
    html: CSV_CLEANER_HTML,
  },
  {
    id: 'api-workbench',
    title: 'API & Webhook Workbench',
    category: 'productivity',
    categoryLabel: 'Productivity',
    fileName: 'api-workbench.html',
    summary:
      'Send GET/POST/PUT/PATCH/DELETE requests with custom JSON headers and body, inspect timing and response payloads, and copy cURL commands.',
    followUpHint: 'Use for quick CORS-enabled endpoint tests or ask WesAI to add pre-filled presets.',
    html: API_WORKBENCH_HTML,
  },
  {
    id: 'unit-economics-calc',
    title: 'Runway & Unit Economics Calculator',
    category: 'finance',
    categoryLabel: 'Finance',
    fileName: 'unit-economics-calc.html',
    summary:
      'Interactive startup runway, break-even MRR, LTV:CAC, and payback calculator with an 18-month cash curve and CSV projection export.',
    followUpHint: 'Tweak burn, growth, or gross margin live—or ask WesAI to add hiring or fundraising scenarios.',
    html: RUNWAY_CALC_HTML,
  },
  {
    id: 'sprint-planner',
    title: 'Sprint Scope & Release Checklist',
    category: 'productivity',
    categoryLabel: 'Productivity',
    fileName: 'sprint-planner.html',
    summary:
      'Lightweight release checklist with priority & effort points rollup, status filtering, inline updates, and clean Markdown export.',
    followUpHint: 'Track sprint tasks interactively or ask WesAI to pre-populate items from your thread.',
    html: SPRINT_PLANNER_HTML,
  },
];
