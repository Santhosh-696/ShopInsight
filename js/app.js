/**
 * E-Commerce Customer Analysis Dashboard
 * CSV/Excel upload, settings, KPIs + Chart.js visualizations.
 */

const DATA_URL = "data/sales_data.csv";
const SETTINGS_KEY = "shopinsight_settings";
const UPLOAD_CACHE_KEY = "shopinsight_uploaded_csv";

const CHART_COLORS = [
  "#3b82f6",
  "#8b5cf6",
  "#06b6d4",
  "#f59e0b",
  "#ec4899",
  "#10b981",
  "#f97316",
  "#6366f1",
];

/** Column detection: keyword patterns (normalized header is matched with includes / regex). */
const FIELD_DETECTORS = {
  order_id: {
    keywords: ["order_id", "orderid", "order_no", "order_number", "transaction_id", "invoice", "invoice_no", "txn", "bill_no"],
    patterns: [/^order/, /transaction/, /invoice/, /^id$/],
  },
  customer_id: {
    keywords: ["customer_id", "customerid", "cust_id", "client_id", "user_id", "account_id", "member_id"],
    patterns: [/customer.*id/, /client.*id/, /cust.*id/],
  },
  customer_name: {
    keywords: ["customer_name", "customer", "client_name", "client", "buyer", "full_name", "contact_name", "ship_to", "billing_name"],
    patterns: [/customer/, /client/, /buyer/, /contact/, /^name$/],
  },
  country: {
    keywords: ["country", "nation", "region", "territory", "market", "geo", "location", "state", "city"],
    patterns: [/country/, /nation/, /region/, /location/, /territory/],
  },
  product: {
    keywords: ["product", "product_name", "item", "item_name", "sku", "description", "product_title", "merchandise", "article"],
    patterns: [/product/, /item/, /sku/, /description/, /title/],
  },
  category: {
    keywords: ["category", "product_category", "type", "department", "segment", "class", "group", "product_type"],
    patterns: [/category/, /department/, /segment/, /product.type/],
  },
  quantity: {
    keywords: ["quantity", "qty", "units", "unit_sold", "items", "count", "volume"],
    patterns: [/quantity/, /^qty/, /units/, /items.sold/],
  },
  unit_price: {
    keywords: ["unit_price", "unitprice", "price", "rate", "unit_cost", "selling_price", "list_price", "mrp"],
    patterns: [/unit.*price/, /^price$/, /rate/, /unit.cost/],
  },
  line_total: {
    keywords: ["revenue", "total", "amount", "sales", "line_total", "order_total", "grand_total", "value", "net_sales", "gross"],
    patterns: [/revenue/, /^total/, /amount/, /sales/, /value/],
  },
  order_date: {
    keywords: ["order_date", "date", "purchase_date", "transaction_date", "invoice_date", "created_at", "order_time", "ship_date"],
    patterns: [/date/, /created/, /timestamp/, /ordered/, /purchase/],
  },
};

const DEFAULT_SETTINGS = {
  title: "E-Commerce Customer Analysis",
  currency: "USD",
  theme: "dark",
  topN: 8,
  animations: true,
};

const chartInstances = {};
let allRows = [];
let dataSourceName = "data/sales_data.csv";
let settings = { ...DEFAULT_SETTINGS };
let currencyFormatter;
let currencyPreciseFormatter;

function loadSettings() {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    if (saved) settings = { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettingsToStorage() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function buildFormatters() {
  currencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: settings.currency,
    maximumFractionDigits: 0,
  });
  currencyPreciseFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: settings.currency,
  });
}

function formatCurrency(value, precise = false) {
  return (precise ? currencyPreciseFormatter : currencyFormatter).format(value);
}

function applyTheme() {
  document.documentElement.setAttribute("data-theme", settings.theme);
}

function applyDashboardTitle() {
  const headerTitle = document.querySelector(".header h2");
  if (headerTitle) headerTitle.textContent = settings.title;
  document.title = `${settings.title} | ShopInsight`;
}

function getChartTextColor() {
  return getComputedStyle(document.documentElement).getPropertyValue("--chart-legend").trim() || "#8b9cb3";
}

function getChartGridColor() {
  return getComputedStyle(document.documentElement).getPropertyValue("--chart-grid").trim() || "rgba(45, 58, 79, 0.6)";
}

function getChartBorderColor() {
  return getComputedStyle(document.documentElement).getPropertyValue("--chart-border").trim() || "#1a2332";
}

function normalizeHeader(h) {
  return String(h ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function scoreHeaderForField(normHeader, fieldKey) {
  const detector = FIELD_DETECTORS[fieldKey];
  if (!normHeader) return 0;
  let score = 0;
  if (detector.keywords.some((k) => normHeader === k || normHeader.includes(k))) score += 12;
  if (detector.patterns.some((p) => p.test(normHeader))) score += 8;
  return score;
}

function detectColumnMapping(headers) {
  const normalized = headers.map(normalizeHeader);
  const used = new Set();
  const mapping = {};
  const fieldOrder = [
    "order_date",
    "order_id",
    "customer_id",
    "customer_name",
    "line_total",
    "unit_price",
    "quantity",
    "product",
    "category",
    "country",
  ];

  for (const field of fieldOrder) {
    let bestIdx = -1;
    let bestScore = 0;
    normalized.forEach((h, idx) => {
      if (used.has(idx)) return;
      const score = scoreHeaderForField(h, field);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    if (bestIdx >= 0 && bestScore >= 8) {
      mapping[field] = bestIdx;
      used.add(bestIdx);
    }
  }

  const unusedIndices = normalized.map((_, i) => i).filter((i) => !used.has(i));
  return { mapping, normalized, unusedIndices };
}

function parseNumber(val) {
  if (val === null || val === undefined || val === "") return NaN;
  if (typeof val === "number") return val;
  const cleaned = String(val).replace(/[^0-9.\-]/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function parseFlexibleDate(val, fallback) {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (val === null || val === undefined || val === "") return fallback;

  const num = Number(val);
  if (Number.isFinite(num) && num > 20000 && num < 80000) {
    const excelEpoch = new Date(1899, 11, 30);
    const d = new Date(excelEpoch.getTime() + num * 86400000);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const str = String(val).trim();
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) return d;

  const parts = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (parts) {
    let y = Number(parts[3]);
    if (y < 100) y += 2000;
    const parsed = new Date(y, Number(parts[1]) - 1, Number(parts[2]));
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  return fallback;
}

function slugId(text, prefix, rowNum) {
  const base = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return base ? `${prefix}-${base}` : `${prefix}-${rowNum}`;
}

function inferCategory(product, values, unusedIndices, mappedSet) {
  for (const idx of unusedIndices) {
    if (mappedSet.has(idx)) continue;
    const v = String(values[idx] ?? "").trim();
    if (v && v.length < 40 && Number.isNaN(parseNumber(v))) return v;
  }
  const word = String(product || "").trim().split(/\s+/)[0];
  return word || "General";
}

function cellValue(values, idx) {
  if (idx === undefined || idx < 0) return "";
  const v = values[idx];
  if (v === null || v === undefined) return "";
  return v;
}

function parseCSVLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function rowsFromArrays(headers, dataRows) {
  const { mapping, unusedIndices } = detectColumnMapping(headers);
  const nonEmpty = dataRows.filter((row) => row.some((cell) => String(cell ?? "").trim() !== ""));

  const rows = nonEmpty.map((values, i) => {
    const get = (key) => {
      const idx = mapping[key];
      const raw = cellValue(values, idx);
      return typeof raw === "string" ? raw.trim() : raw;
    };

    const rowNum = i + 1;
    const fallbackDate = new Date(2024, 0, 1);
    fallbackDate.setDate(fallbackDate.getDate() + i);

    const mappedSet = new Set(Object.values(mapping).filter((idx) => idx >= 0));

    let customer_name = String(get("customer_name") || "").trim();
    let customer_id = String(get("customer_id") || "").trim();
    let order_id = String(get("order_id") || "").trim();
    let country = String(get("country") || "").trim();
    let product = String(get("product") || "").trim();
    let category = String(get("category") || "").trim();

    if (!customer_name && customer_id) customer_name = customer_id;
    if (!customer_name) {
      const textCol = unusedIndices.find((idx) => {
        if (mappedSet.has(idx)) return false;
        const v = String(values[idx] ?? "").trim();
        return v && Number.isNaN(parseNumber(v)) && v.length < 80;
      });
      if (textCol !== undefined) customer_name = String(values[textCol]).trim();
    }
    if (!customer_name) customer_name = `Customer ${rowNum}`;

    if (!customer_id) customer_id = slugId(customer_name, "C", rowNum);
    if (!order_id) order_id = `ORD-${rowNum}`;

    if (!country) country = "Not specified";

    if (!product) {
      const itemCol = unusedIndices.find((idx) => {
        const v = String(values[idx] ?? "").trim();
        return v && !mappedSet.has(idx) && Number.isNaN(parseNumber(v));
      });
      product = itemCol !== undefined ? String(values[itemCol]).trim() : "Item";
    }
    if (!category) category = inferCategory(product, values, unusedIndices, mappedSet);

    let quantity = parseNumber(get("quantity"));
    if (!Number.isFinite(quantity) || quantity <= 0) quantity = 1;

    let unit_price = parseNumber(get("unit_price"));
    const line_total = parseNumber(get("line_total"));

    if (!Number.isFinite(unit_price) || unit_price < 0) {
      if (Number.isFinite(line_total) && line_total > 0) {
        unit_price = line_total / quantity;
      } else {
        const numCol = unusedIndices
          .filter((idx) => !mappedSet.has(idx))
          .map((idx) => ({ idx, n: parseNumber(values[idx]) }))
          .filter(({ n }) => Number.isFinite(n) && n > 0)
          .sort((a, b) => b.n - a.n)[0];
        unit_price = numCol ? numCol.n / quantity : 0;
      }
    }

    let revenue = Number.isFinite(line_total) && line_total > 0 ? line_total : quantity * unit_price;
    if (!Number.isFinite(revenue)) revenue = 0;

    const order_date = parseFlexibleDate(get("order_date"), fallbackDate);

    return {
      order_id,
      customer_id,
      customer_name,
      country,
      product,
      category,
      quantity,
      unit_price: Number.isFinite(unit_price) ? unit_price : 0,
      order_date,
      revenue,
      year: order_date.getFullYear(),
      month: order_date.getMonth(),
    };
  });

  return { rows, mapping };
}

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) throw new Error("File is empty or has no data rows.");
  const headers = parseCSVLine(lines[0]);
  const dataRows = lines.slice(1).map(parseCSVLine);
  return rowsFromArrays(headers, dataRows).rows;
}

function parseExcel(arrayBuffer) {
  if (typeof XLSX === "undefined") {
    throw new Error("Excel support failed to load. Use CSV or refresh the page.");
  }
  const workbook = XLSX.read(arrayBuffer, { type: "array", cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (rows.length < 2) throw new Error("Spreadsheet is empty or has no data rows.");
  const headers = rows[0].map(String);
  return rowsFromArrays(headers, rows.slice(1)).rows;
}

function filterByYear(rows, year) {
  if (year === "all") return rows;
  return rows.filter((r) => String(r.year) === String(year));
}

function sumRevenue(rows) {
  return rows.reduce((s, r) => s + r.revenue, 0);
}

function groupBy(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(row);
  }
  return map;
}

function monthlyRevenue(rows) {
  const byMonth = groupBy(rows, (r) => `${r.year}-${String(r.month + 1).padStart(2, "0")}`);
  const sorted = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return {
    labels: sorted.map(([k]) => {
      const [y, m] = k.split("-");
      const date = new Date(Number(y), Number(m) - 1);
      return date.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    }),
    values: sorted.map(([, items]) => sumRevenue(items)),
  };
}

function topProducts(rows, limit) {
  const byProduct = groupBy(rows, (r) => r.product);
  const ranked = [...byProduct.entries()]
    .map(([product, items]) => ({ product, revenue: sumRevenue(items) }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, limit);
  return {
    labels: ranked.map((r) => r.product),
    values: ranked.map((r) => r.revenue),
  };
}

function countrySales(rows) {
  const byCountry = groupBy(rows, (r) => r.country);
  const ranked = [...byCountry.entries()]
    .map(([country, items]) => ({ country, revenue: sumRevenue(items) }))
    .sort((a, b) => b.revenue - a.revenue);
  return {
    labels: ranked.map((r) => r.country),
    values: ranked.map((r) => r.revenue),
  };
}

function categorySales(rows) {
  const byCat = groupBy(rows, (r) => r.category);
  const ranked = [...byCat.entries()]
    .map(([category, items]) => ({ category, revenue: sumRevenue(items) }))
    .sort((a, b) => b.revenue - a.revenue);
  return {
    labels: ranked.map((r) => r.category),
    values: ranked.map((r) => r.revenue),
  };
}

function topCustomers(rows, limit) {
  const byCustomer = groupBy(rows, (r) => r.customer_id);
  return [...byCustomer.entries()]
    .map(([, items]) => {
      const first = items[0];
      const orders = new Set(items.map((r) => r.order_id)).size;
      const spend = sumRevenue(items);
      return {
        name: first.customer_name,
        country: first.country,
        orders,
        spend,
        avgOrder: spend / orders,
      };
    })
    .sort((a, b) => b.spend - a.spend)
    .slice(0, limit);
}

function destroyChart(id) {
  if (chartInstances[id]) {
    chartInstances[id].destroy();
    delete chartInstances[id];
  }
}

function currencyAxisCallback(value) {
  const sym = currencyPreciseFormatter.formatToParts(0).find((p) => p.type === "currency")?.value || "$";
  if (value >= 1000000) return `${sym}${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${sym}${(value / 1000).toFixed(0)}k`;
  return formatCurrency(value, true);
}

function defaultChartOptions() {
  const legendColor = getChartTextColor();
  const gridColor = getChartGridColor();
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: settings.animations,
    plugins: {
      legend: {
        labels: { color: legendColor, font: { family: "'DM Sans', sans-serif" } },
      },
    },
    scales: {
      x: {
        ticks: { color: legendColor },
        grid: { color: gridColor },
      },
      y: {
        ticks: { color: legendColor, callback: currencyAxisCallback },
        grid: { color: gridColor },
      },
    },
  };
}

function renderMonthlyChart(data) {
  destroyChart("monthly");
  const ctx = document.getElementById("monthlyRevenueChart");
  chartInstances.monthly = new Chart(ctx, {
    type: "line",
    data: {
      labels: data.labels,
      datasets: [
        {
          label: "Revenue",
          data: data.values,
          borderColor: CHART_COLORS[0],
          backgroundColor: "rgba(59, 130, 246, 0.12)",
          fill: true,
          tension: 0.35,
          pointRadius: 4,
        },
      ],
    },
    options: {
      ...defaultChartOptions(),
      plugins: { ...defaultChartOptions().plugins, legend: { display: false } },
    },
  });
}

function renderBarChart(canvasId, key, labels, values, horizontal = false) {
  destroyChart(key);
  const ctx = document.getElementById(canvasId);
  chartInstances[key] = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Revenue",
          data: values,
          backgroundColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
          borderRadius: 6,
        },
      ],
    },
    options: {
      ...defaultChartOptions(),
      indexAxis: horizontal ? "y" : "x",
      plugins: { ...defaultChartOptions().plugins, legend: { display: false } },
    },
  });
}

function renderDoughnut(canvasId, key, labels, values) {
  destroyChart(key);
  const ctx = document.getElementById(canvasId);
  chartInstances[key] = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
          borderWidth: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: settings.animations,
      plugins: {
        legend: {
          position: "right",
          labels: {
            color: getChartTextColor(),
            padding: 12,
            font: { family: "'DM Sans', sans-serif" },
          },
        },
      },
    },
  });
}

function renderPie(canvasId, key, labels, values) {
  destroyChart(key);
  const ctx = document.getElementById(canvasId);
  chartInstances[key] = new Chart(ctx, {
    type: "pie",
    data: {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: labels.map((_, i) => CHART_COLORS[i % CHART_COLORS.length]),
          borderWidth: 2,
          borderColor: getChartBorderColor(),
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: settings.animations,
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: getChartTextColor(), font: { family: "'DM Sans', sans-serif" } },
        },
      },
    },
  });
}

function updateKPIs(rows) {
  const revenue = sumRevenue(rows);
  const orders = new Set(rows.map((r) => r.order_id)).size;
  const customers = new Set(rows.map((r) => r.customer_id)).size;
  const aov = orders ? revenue / orders : 0;

  document.getElementById("kpiRevenue").textContent = formatCurrency(revenue);
  document.getElementById("kpiOrders").textContent = orders.toLocaleString();
  document.getElementById("kpiCustomers").textContent = customers.toLocaleString();
  document.getElementById("kpiAov").textContent = formatCurrency(aov, true);

  const months = new Set(rows.map((r) => `${r.year}-${r.month}`)).size;
  document.getElementById("kpiRevenueMeta").textContent =
    months > 0 ? `Across ${months} month(s) in view` : "—";
}

function updateCustomerTable(customers) {
  const tbody = document.getElementById("topCustomersBody");
  if (!customers.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="loading">No data for selected filters.</td></tr>';
    return;
  }
  tbody.innerHTML = customers
    .map(
      (c, i) => `
    <tr>
      <td class="rank">#${i + 1}</td>
      <td>${escapeHtml(c.name)}</td>
      <td>${escapeHtml(c.country)}</td>
      <td>${c.orders}</td>
      <td>${formatCurrency(c.spend, true)}</td>
      <td>${formatCurrency(c.avgOrder, true)}</td>
    </tr>`
    )
    .join("");
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function populateYearFilter(rows) {
  const select = document.getElementById("yearFilter");
  const years = [...new Set(rows.map((r) => r.year))].filter(Boolean).sort();
  const current = select.value;
  select.innerHTML =
    '<option value="all">All years</option>' +
    years.map((y) => `<option value="${y}">${y}</option>`).join("");
  if (years.includes(Number(current)) || current === "all") {
    select.value = current;
  }
}

function updateDataSourceLabel() {
  document.getElementById("dataSourceLabel").textContent = dataSourceName;
}

function showUploadStatus(fileName, rowCount) {
  const status = document.getElementById("uploadStatus");
  status.hidden = false;
  document.getElementById("uploadFileName").textContent = fileName;
  document.getElementById("uploadFileMeta").textContent = `${rowCount.toLocaleString()} rows loaded · Dashboard updated`;
}

function hideUploadStatus() {
  document.getElementById("uploadStatus").hidden = true;
}

function setRows(rows, sourceLabel) {
  allRows = rows;
  dataSourceName = sourceLabel;
  updateDataSourceLabel();
  populateYearFilter(allRows);
  renderDashboard(allRows);
  clearBanners();
}

function renderDashboard(rows) {
  if (!rows.length) return;
  const filtered = filterByYear(rows, document.getElementById("yearFilter").value);
  const topN = settings.topN;

  updateKPIs(filtered);
  renderMonthlyChart(monthlyRevenue(filtered));

  const products = topProducts(filtered, topN);
  renderBarChart("topProductsChart", "products", products.labels, products.values);

  const countries = countrySales(filtered);
  renderDoughnut("countrySalesChart", "countries", countries.labels, countries.values);

  const categories = categorySales(filtered);
  renderPie("categoryChart", "categories", categories.labels, categories.values);

  const customers = topCustomers(filtered, topN);
  renderBarChart(
    "customerSpendingChart",
    "customers",
    customers.map((c) => c.name),
    customers.map((c) => c.spend),
    true
  );
  updateCustomerTable(customers);
}

function clearBanners() {
  document.querySelector(".error-banner")?.remove();
  document.querySelector(".success-banner")?.remove();
}

function showError(message) {
  clearBanners();
  const main = document.querySelector(".main");
  const banner = document.createElement("div");
  banner.className = "error-banner";
  banner.textContent = message;
  main.insertBefore(banner, main.firstChild);
}

function showSuccess(message) {
  clearBanners();
  const main = document.querySelector(".main");
  const banner = document.createElement("div");
  banner.className = "success-banner";
  banner.textContent = message;
  main.insertBefore(banner, main.firstChild);
}

async function processUploadedFile(file) {
  const name = file.name;
  const ext = name.split(".").pop().toLowerCase();

  let rows;
  if (ext === "csv") {
    const text = await file.text();
    rows = parseCSV(text);
    try {
      localStorage.setItem(UPLOAD_CACHE_KEY, text);
      localStorage.setItem(`${UPLOAD_CACHE_KEY}_name`, name);
    } catch {
      /* storage full — ignore */
    }
  } else if (ext === "xlsx" || ext === "xls") {
    const buffer = await file.arrayBuffer();
    rows = parseExcel(buffer);
    localStorage.removeItem(UPLOAD_CACHE_KEY);
    localStorage.removeItem(`${UPLOAD_CACHE_KEY}_name`);
  } else {
    throw new Error("Unsupported file type. Use CSV, XLSX, or XLS.");
  }

  if (!rows.length) throw new Error("No data rows found in this file.");

  setRows(rows, name);
  showUploadStatus(name, rows.length);
  showSuccess(`Report "${name}" uploaded successfully with ${rows.length} records.`);
}

function handleFileSelect(fileList) {
  const file = fileList?.[0];
  if (!file) return;
  processUploadedFile(file).catch((err) => showError(err.message));
}

async function loadSampleData() {
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(`Could not load sample data (${res.status})`);
    const text = await res.text();
    setRows(parseCSV(text), DATA_URL);
    hideUploadStatus();
    showSuccess("Sample dataset loaded.");
  } catch (err) {
    const cached = localStorage.getItem(UPLOAD_CACHE_KEY);
    const cachedName = localStorage.getItem(`${UPLOAD_CACHE_KEY}_name`);
    if (cached) {
      setRows(parseCSV(cached), cachedName || "Uploaded report (saved)");
      showUploadStatus(cachedName || "Saved upload", allRows.length);
      return;
    }
    showError(
      `${err.message}. Upload a CSV/Excel file, or run "npx serve ." to load the sample dataset.`
    );
    document.getElementById("topCustomersBody").innerHTML =
      '<tr><td colspan="6" class="loading">Upload a report or load sample data.</td></tr>';
  }
}

function openSettingsModal() {
  document.getElementById("settingTitle").value = settings.title;
  document.getElementById("settingCurrency").value = settings.currency;
  document.getElementById("settingTheme").value = settings.theme;
  document.getElementById("settingTopN").value = settings.topN;
  document.getElementById("settingAnimations").checked = settings.animations;
  document.getElementById("settingsModal").hidden = false;
}

function closeSettingsModal() {
  document.getElementById("settingsModal").hidden = true;
}

function readSettingsFromForm() {
  return {
    title: document.getElementById("settingTitle").value.trim() || DEFAULT_SETTINGS.title,
    currency: document.getElementById("settingCurrency").value,
    theme: document.getElementById("settingTheme").value,
    topN: Math.min(20, Math.max(3, Number(document.getElementById("settingTopN").value) || 8)),
    animations: document.getElementById("settingAnimations").checked,
  };
}

function applySettings() {
  buildFormatters();
  applyTheme();
  applyDashboardTitle();
  if (allRows.length) renderDashboard(allRows);
}

function saveSettings() {
  settings = readSettingsFromForm();
  saveSettingsToStorage();
  applySettings();
  closeSettingsModal();
  showSuccess("Settings saved.");
}

function resetSettings() {
  settings = { ...DEFAULT_SETTINGS };
  saveSettingsToStorage();
  applySettings();
  openSettingsModal();
}

function initUpload() {
  const zone = document.getElementById("uploadZone");
  const input = document.getElementById("reportUpload");
  const quickInput = document.getElementById("quickUpload");

  document.getElementById("browseReportBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    input.click();
  });

  zone.addEventListener("click", () => input.click());
  zone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      input.click();
    }
  });

  input.addEventListener("change", (e) => handleFileSelect(e.target.files));
  quickInput.addEventListener("change", (e) => handleFileSelect(e.target.files));

  ["dragenter", "dragover"].forEach((ev) => {
    zone.addEventListener(ev, (e) => {
      e.preventDefault();
      zone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach((ev) => {
    zone.addEventListener(ev, (e) => {
      e.preventDefault();
      zone.classList.remove("dragover");
    });
  });
  zone.addEventListener("drop", (e) => handleFileSelect(e.dataTransfer.files));

  document.getElementById("clearUploadBtn").addEventListener("click", () => {
    localStorage.removeItem(UPLOAD_CACHE_KEY);
    localStorage.removeItem(`${UPLOAD_CACHE_KEY}_name`);
    hideUploadStatus();
    loadSampleData();
  });
}

function initSettings() {
  const open = () => openSettingsModal();
  document.getElementById("openSettingsBtn").addEventListener("click", open);
  document.getElementById("openSettingsHeaderBtn").addEventListener("click", open);
  document.getElementById("closeSettingsBtn").addEventListener("click", closeSettingsModal);
  document.getElementById("saveSettingsBtn").addEventListener("click", saveSettings);
  document.getElementById("resetSettingsBtn").addEventListener("click", resetSettings);

  document.getElementById("settingsModal").addEventListener("click", (e) => {
    if (e.target.id === "settingsModal") closeSettingsModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.getElementById("settingsModal").hidden) {
      closeSettingsModal();
    }
  });
}

function initNav() {
  document.querySelectorAll(".nav-link[data-section]").forEach((link) => {
    link.addEventListener("click", () => {
      document.querySelectorAll(".nav-link").forEach((l) => l.classList.remove("active"));
      link.classList.add("active");
    });
  });
}

function init() {
  loadSettings();
  buildFormatters();
  applyTheme();
  applyDashboardTitle();
  initUpload();
  initSettings();
  initNav();

  document.getElementById("yearFilter").addEventListener("change", () => {
    if (allRows.length) renderDashboard(allRows);
  });
  document.getElementById("refreshBtn").addEventListener("click", loadSampleData);

  loadSampleData();
}

init();
