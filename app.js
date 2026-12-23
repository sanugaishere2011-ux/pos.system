import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const root = document.getElementById("app");
const config = window.POS_CONFIG || {};

if (
  !config.SUPABASE_URL ||
  !config.SUPABASE_ANON_KEY ||
  config.SUPABASE_URL.includes("PASTE_") ||
  config.SUPABASE_ANON_KEY.includes("PASTE_")
) {
  root.innerHTML = `
    <main class="setup-screen">
      <section class="setup-card">
        <h1>Finish connecting your POS</h1>
        <p>Check the Supabase URL and publishable/anon key in <strong>config.js</strong>.</p>
      </section>
    </main>`;
} else {
  startApp(createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY));
}

function startApp(supabase) {
  const state = {
    session: null,
    view: "dashboard",
    loading: false,

    products: [],
    customers: [],
    sales: [],
    saleItems: [],
    credits: [],
    creditPayments: [],
    expenses: [],
    categories: [],

    settings: {
      shop_name: "Suneth Entarprises[zeno]",
      address: "",
      phone: ""
    },

    cart: [],
    catalogSearch: "",
    inventorySearch: "",
    salesSearch: "",
    customerSearch: "",
    expenseSearch: "",

    posCustomerId: "",
    paymentMethod: "cash",
    tendered: "",
    creditDueDate: addDaysToKey(todayKey(), 30),

    reportPeriod: "month",
    reportDate: todayKey(),

    modal: null,
    invoice: null,
    returnView: "pos"
  };

  const navItems = [
    ["dashboard", "Dashboard"],
    ["pos", "POS"],
    ["inventory", "Inventory"],
    ["customers", "Customers"],
    ["credit", "Credit"],
    ["expenses", "Expenses"],
    ["reports", "Reports"],
    ["settings", "Settings"]
  ];

  let toastTimer;

  root.addEventListener("click", handleClick);
  root.addEventListener("input", handleInput);
  root.addEventListener("change", handleChange);
  root.addEventListener("submit", handleSubmit);

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function money(value) {
    return `LKR ${Number(value || 0).toLocaleString("en-LK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  function roundMoney(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  function todayKey() {
    return dateToKey(new Date());
  }

  function dateToKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function addDaysToKey(key, amount) {
    const [year, month, day] = String(key).split("-").map(Number);
    const date = new Date(year, month - 1, day);
    date.setDate(date.getDate() + Number(amount));
    return dateToKey(date);
  }

  function localDateKey(value) {
    if (!value) return "";

    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : dateToKey(date);
  }

  function formatDate(value) {
    if (!value) return "—";

    const text = String(value);
    let date;

    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const [year, month, day] = text.split("-").map(Number);
      date = new Date(year, month - 1, day);
    } else {
      date = new Date(value);
    }

    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
  }

  function formatDateOnly(value) {
    if (!value) return "—";

    const text = String(value);
    let date;

    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const [year, month, day] = text.split("-").map(Number);
      date = new Date(year, month - 1, day);
    } else {
      date = new Date(value);
    }

    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString();
  }

  function paymentLabel(method) {
    return ({
      cash: "Cash",
      card: "Card",
      other: "Other",
      credit: "Credit"
    })[method] || method || "—";
  }

  function showToast(message, type = "success") {
    const node = document.getElementById("toast");
    if (!node) return;

    node.textContent = message;
    node.className = `toast ${type} show`;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("show"), 4000);
  }

  function render() {
    if (state.invoice) {
      root.innerHTML = renderInvoice();
      return;
    }

    if (!state.session) {
      root.innerHTML = renderLogin();
      return;
    }

    const nav = navItems.map(([view, label]) => `
      <button class="nav-button ${state.view === view ? "active" : ""}"
        data-view="${view}">${label}</button>
    `).join("");

    const content = state.loading
      ? `<section class="panel loading-panel">Loading shop data…</section>`
      : renderPage();

    root.innerHTML = `
      <div class="app-shell">
        <header class="topbar">
          <a class="brand" href="#" aria-label="Spare Parts POS">
            <span class="brand-mark">SP</span>
            <span>
              <strong>Spare Parts POS</strong>
              <small>Shop management</small>
            </span>
          </a>

          <nav class="main-nav">${nav}</nav>

          <div class="account-area">
            <span class="account-email">${esc(state.session.user?.email || "Owner")}</span>
            <button class="button button-light button-small" data-action="logout">Sign out</button>
          </div>
        </header>

        <main class="content">${content}</main>
        ${renderModal()}
        <div id="toast" class="toast" role="status"></div>
      </div>`;
  }

  function renderLogin() {
    return `
      <main class="login-page">
        <section class="login-card">
          <div class="brand login-brand">
            <span class="brand-mark">SP</span>
            <span><strong>Spare Parts POS</strong><small>Owner sign in</small></span>
          </div>

          <h1>Welcome back</h1>
          <p class="muted">Sign in to manage your shop and record sales.</p>

          <form data-form="login">
            <label>Email
              <input name="email" type="email" autocomplete="username" required>
            </label>
            <label>Password
              <input name="password" type="password" autocomplete="current-password" required>
            </label>
            <button class="button button-primary button-full" type="submit">Sign in</button>
          </form>

          <p class="login-footnote">Owner accounts are created in Supabase. There is no public sign-up page.</p>
        </section>
        <div id="toast" class="toast" role="status"></div>
      </main>`;
  }

  function renderPage() {
    switch (state.view) {
      case "pos": return renderPOS();
      case "inventory": return renderInventory();
      case "customers": return renderCustomers();
      case "credit": return renderCredit();
      case "expenses": return renderExpenses();
      case "reports": return renderReports();
      case "settings": return renderSettings();
      default: return renderDashboard();
    }
  }

  async function readAll(table) {
    const pageSize = 1000;
    let from = 0;
    const rows = [];

    while (true) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1);

      if (error) throw error;

      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
      from += pageSize;
    }

    return rows;
  }

  async function refreshData({ renderAfter = true } = {}) {
    if (!state.session) return;

    if (renderAfter) {
      state.loading = true;
      render();
    }

    try {
      const [
        products,
        customers,
        sales,
        saleItems,
        credits,
        creditPayments,
        expenses,
        categories,
        settingsResult
      ] = await Promise.all([
        readAll("products"),
        readAll("customers"),
        readAll("sales"),
        readAll("sale_items"),
        readAll("customer_credits"),
        readAll("credit_payments"),
        readAll("expenses"),
        readAll("expense_categories"),
        supabase.from("shop_settings").select("*").eq("id", 1).maybeSingle()
      ]);

      if (settingsResult.error) throw settingsResult.error;

      state.products = products.sort((a, b) => a.name.localeCompare(b.name));
      state.customers = customers.sort((a, b) => a.name.localeCompare(b.name));
      state.sales = sales.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      state.saleItems = saleItems;
      state.credits = credits.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
      state.creditPayments = creditPayments.sort(
        (a, b) => new Date(b.payment_date) - new Date(a.payment_date)
      );
      state.expenses = expenses.sort(
        (a, b) => String(b.expense_date).localeCompare(String(a.expense_date))
      );
      state.categories = categories.sort((a, b) => a.name.localeCompare(b.name));
      state.settings = settingsResult.data || {
        shop_name: "Spare Parts Shop",
        address: "",
        phone: ""
      };

      if (state.posCustomerId && !state.customers.some(c => c.id === state.posCustomerId)) {
        state.posCustomerId = "";
      }

      state.loading = false;
      if (renderAfter) render();
    } catch (error) {
      state.loading = false;
      if (renderAfter) render();
      throw error;
    }
  }

  function simpleTable(headers, rows, emptyMessage = "No records found.") {
    return `
      <div class="table-wrap">
        <table>
          <thead><tr>${headers.map(header => `<th>${esc(header)}</th>`).join("")}</tr></thead>
          <tbody>
            ${rows.length
              ? rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell ?? "—")}</td>`).join("")}</tr>`).join("")
              : `<tr><td colspan="${headers.length}" class="table-empty">${esc(emptyMessage)}</td></tr>`
            }
          </tbody>
        </table>
      </div>`;
  }

  function salesForToday() {
    const today = todayKey();
    return state.sales.filter(sale => localDateKey(sale.created_at) === today);
  }

  function totalOutstanding() {
    return state.credits.reduce((sum, credit) => sum + Number(credit.balance || 0), 0);
  }

  function renderDashboard() {
    const todaySales = salesForToday();
    const todayRevenue = todaySales.reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);
    const lowStock = state.products.filter(
      product => Number(product.stock) <= Number(product.low_stock_threshold)
    );
    const outstanding = totalOutstanding();
    const overdue = state.credits.filter(
      credit => Number(credit.balance) > 0 && credit.due_date < todayKey()
    );
    const stockCost = state.products.reduce(
      (sum, product) => sum + Number(product.cost || 0) * Number(product.stock || 0),
      0
    );

    const reminders = state.credits
      .filter(credit => {
        if (Number(credit.balance) <= 0) return false;
        return credit.due_date <= addDaysToKey(todayKey(), 7);
      })
      .slice(0, 6);

    return `
      <div class="page-heading">
        <div>
          <p class="eyebrow">SHOP OVERVIEW</p>
          <h1>Dashboard</h1>
          <p class="muted">Today’s sales, stock, and customer balances.</p>
        </div>
        <button class="button button-primary" data-view="pos">＋ New sale</button>
      </div>

      <section class="stat-grid">
        <article class="stat-card"><span>Sales today</span><strong>${todaySales.length}</strong><small>Recorded transactions</small></article>
        <article class="stat-card"><span>Revenue today</span><strong>${money(todayRevenue)}</strong><small>No tax or VAT applied</small></article>
        <article class="stat-card"><span>Parts in catalogue</span><strong>${state.products.length}</strong><small>Inventory items</small></article>
        <article class="stat-card"><span>Low-stock parts</span><strong>${lowStock.length}</strong><small>At or below reorder level</small></article>
      </section>

      <section class="stat-grid stat-grid-small">
        <article class="stat-card"><span>Customer credit outstanding</span><strong>${money(outstanding)}</strong><small>Balance owed to the shop</small></article>
        <article class="stat-card"><span>Overdue credit accounts</span><strong>${overdue.length}</strong><small>Past their due date</small></article>
      </section>

      <section class="dashboard-grid">
        <article class="panel">
          <div class="panel-heading">
            <div><h2>Credit reminders</h2><p class="muted">Overdue or due in the next 7 days</p></div>
            <button class="text-button" data-view="credit">View credit</button>
          </div>
          ${reminders.length ? `
            <div class="low-stock-list">
              ${reminders.map(credit => {
                const customer = state.customers.find(item => item.id === credit.customer_id);
                const overdueText = credit.due_date < todayKey() ? "Overdue" : `Due ${formatDateOnly(credit.due_date)}`;
                return `
                  <div class="low-stock-row">
                    <div>
                      <strong>${esc(customer?.name || "Unknown customer")}</strong>
                      <small>${esc(overdueText)} · Balance ${money(credit.balance)}</small>
                    </div>
                    <button class="text-button" data-action="open-credit-payment"
                      data-id="${esc(credit.customer_id)}">Record payment</button>
                  </div>`;
              }).join("")}
            </div>
          ` : `<p class="empty-state">No overdue or upcoming credit payments.</p>`}
        </article>

        <article class="panel">
          <div class="panel-heading">
            <div><h2>Stock value at cost</h2><p class="muted">Estimated value of current stock</p></div>
          </div>
          <div class="large-metric">${money(stockCost)}</div>
          <p class="muted">${lowStock.length} part(s) are at or below their low-stock alert.</p>
        </article>
      </section>

      <article class="panel">
        <div class="panel-heading">
          <div><h2>Recent sales</h2><p class="muted">Latest recorded transactions</p></div>
          <button class="text-button" data-view="sales">View sales</button>
        </div>
        ${salesTable(state.sales.slice(0, 5))}
      </article>`;
  }

  function renderPOS() {
    const total = cartTotal();
    const selectedAmount = state.tendered === "" ? total.toFixed(2) : state.tendered;

    return `
      <div class="page-heading">
        <div>
          <p class="eyebrow">CHECKOUT</p>
          <h1>Point of sale</h1>
          <p class="muted">Search for a part, add it to the cart, and complete the sale.</p>
        </div>
        <span class="status-pill">LKR · No tax/VAT</span>
      </div>

      <section class="pos-layout">
        <article class="panel catalogue-panel">
          <div class="panel-heading">
            <div><h2>Parts catalogue</h2><p class="muted">Search by name, part number, brand, fitment, or rack.</p></div>
          </div>
          <input class="search-input" data-search="catalog" type="search"
            placeholder="Search parts…" value="${esc(state.catalogSearch)}">
          <div id="product-grid" class="product-grid">${productCards()}</div>
        </article>

        <aside class="panel cart-panel">
          <div class="panel-heading">
            <div><h2>Current sale</h2><p class="muted">${state.cart.length} line(s)</p></div>
            ${state.cart.length ? `<button class="text-button danger-text" data-action="clear-cart">Clear</button>` : ""}
          </div>

          <div class="cart-items">${cartLines()}</div>
          <div class="cart-total-row"><span>Total</span><strong>${money(total)}</strong></div>

          <form data-form="checkout" class="checkout-form">
            <label>Customer (optional for non-credit sales)
              <select name="customer_id">
                <option value="">Walk-in / no customer</option>
                ${state.customers.map(customer => `
                  <option value="${esc(customer.id)}"
                    ${state.posCustomerId === customer.id ? "selected" : ""}>
                    ${esc(customer.name)}${customer.phone ? ` · ${esc(customer.phone)}` : ""}
                  </option>
                `).join("")}
              </select>
            </label>

            <button class="text-button align-left" type="button" data-action="new-customer-from-pos">
              ＋ Add a customer
            </button>

            <label>Payment method
              <select name="payment_method">
                <option value="cash" ${state.paymentMethod === "cash" ? "selected" : ""}>Cash</option>
                <option value="card" ${state.paymentMethod === "card" ? "selected" : ""}>Card</option>
                <option value="other" ${state.paymentMethod === "other" ? "selected" : ""}>Other</option>
                <option value="credit" ${state.paymentMethod === "credit" ? "selected" : ""}>Customer credit</option>
              </select>
            </label>

            ${state.paymentMethod === "cash" ? `
              <label>Amount tendered (LKR)
                <input id="amount-tendered" name="amount_tendered" type="number" min="0" step="0.01"
                  value="${esc(selectedAmount)}">
              </label>
              <div id="change-preview" class="change-preview">
                Change due: ${money(Math.max(0, Number(selectedAmount) - total))}
              </div>
            ` : state.paymentMethod === "credit" ? `
              <label>Payment due date
                <input name="credit_due_date" type="date" required
                  min="${todayKey()}" value="${esc(state.creditDueDate)}">
              </label>
              <div class="info-banner">
                This sale will be added to the selected customer’s credit balance.
              </div>
            ` : `
              <label>Amount paid (LKR)
                <input type="number" value="${total.toFixed(2)}" disabled>
              </label>
            `}

            <button class="button button-primary button-full" type="submit"
              ${state.cart.length ? "" : "disabled"}>Complete sale</button>
          </form>
        </aside>
      </section>`;
  }

  function productCards() {
    const query = state.catalogSearch.trim().toLowerCase();

    const products = state.products.filter(product => {
      const text = [
        product.name,
        product.part_number,
        product.brand,
        product.fitment,
        product.rack_location
      ].join(" ").toLowerCase();

      return text.includes(query);
    });

    if (!products.length) {
      return `<div class="empty-state grid-empty">
        ${state.products.length ? "No matching parts found." : "No parts yet. Add parts under Inventory."}
      </div>`;
    }

    return products.map(product => {
      const inCart = state.cart.find(item => item.product_id === product.id)?.quantity || 0;
      const stock = Number(product.stock);
      const unavailable = stock <= 0 || inCart >= stock;

      return `
        <article class="product-card">
          <div class="product-card-top">
            <div>
              <strong>${esc(product.name)}</strong>
              <small>${esc(product.part_number || "No part number")}</small>
            </div>
            <span class="product-stock ${stock <= Number(product.low_stock_threshold) ? "warning-text" : ""}">
              ${stock} in stock
            </span>
          </div>
          ${product.brand ? `<div class="product-detail">${esc(product.brand)}</div>` : ""}
          ${product.fitment ? `<div class="product-detail">${esc(product.fitment)}</div>` : ""}
          <div class="rack-label">Rack: ${esc(product.rack_location || "Not set")}</div>
          <div class="product-card-bottom">
            <strong>${money(product.price)}</strong>
            <button class="button button-small ${unavailable ? "button-disabled" : "button-outline"}"
              data-action="add-to-cart" data-id="${esc(product.id)}" ${unavailable ? "disabled" : ""}>
              ${stock <= 0 ? "Out of stock" : inCart >= stock ? "Cart full" : "Add"}
            </button>
          </div>
        </article>`;
    }).join("");
  }

  function cartTotal() {
    return state.cart.reduce((sum, item) => {
      const product = state.products.find(p => p.id === item.product_id);
      return sum + (product ? Number(product.price) * Number(item.quantity) : 0);
    }, 0);
  }

  function cartLines() {
    const lines = state.cart.map(item => ({
      item,
      product: state.products.find(product => product.id === item.product_id)
    })).filter(line => line.product);

    if (!lines.length) {
      return `<p class="empty-state">Your cart is empty. Add a part to begin.</p>`;
    }

    return lines.map(({ item, product }) => `
      <div class="cart-line">
        <div class="cart-line-info">
          <strong>${esc(product.name)}</strong>
          <small>${money(product.price)} each</small>
          <small>Rack: ${esc(product.rack_location || "Not set")}</small>
        </div>
        <div class="quantity-controls">
          <button aria-label="Decrease quantity" data-action="cart-minus" data-id="${esc(product.id)}">−</button>
          <span>${item.quantity}</span>
          <button aria-label="Increase quantity" data-action="cart-plus" data-id="${esc(product.id)}"
            ${item.quantity >= Number(product.stock) ? "disabled" : ""}>＋</button>
          <button class="remove-line" aria-label="Remove item" data-action="cart-remove"
            data-id="${esc(product.id)}">×</button>
        </div>
      </div>
    `).join("");
  }

  function renderInventory() {
    const lowStock = state.products.filter(
      product => Number(product.stock) <= Number(product.low_stock_threshold)
    ).length;

    return `
      <div class="page-heading">
        <div>
          <p class="eyebrow">PARTS CATALOGUE</p>
          <h1>Inventory</h1>
          <p class="muted">${state.products.length} part(s) · ${lowStock} low on stock</p>
        </div>
        <button class="button button-primary" data-action="new-product">＋ Add part</button>
      </div>

      <article class="panel">
        <input class="search-input" data-search="inventory" type="search"
          placeholder="Search name, part number, brand, fitment, or rack…"
          value="${esc(state.inventorySearch)}">
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Part</th><th>Brand / fitment</th><th>Rack</th><th>On hand</th><th>Cost</th><th>Price</th><th>Actions</th></tr>
            </thead>
            <tbody id="inventory-rows">${inventoryRows()}</tbody>
          </table>
        </div>
      </article>`;
  }

  function inventoryRows() {
    const query = state.inventorySearch.trim().toLowerCase();
    const products = state.products.filter(product =>
      [
        product.name,
        product.part_number,
        product.brand,
        product.fitment,
        product.rack_location
      ].join(" ").toLowerCase().includes(query)
    );

    if (!products.length) {
      return `<tr><td colspan="7" class="table-empty">No parts found. Use “Add part” to create one.</td></tr>`;
    }

    return products.map(product => {
      const low = Number(product.stock) <= Number(product.low_stock_threshold);

      return `
        <tr>
          <td><strong>${esc(product.name)}</strong><small>${esc(product.part_number || "No part number")}</small></td>
          <td>${esc(product.brand || "—")}<small>${esc(product.fitment || "")}</small></td>
          <td><strong>${esc(product.rack_location || "Not set")}</strong></td>
          <td>${low ? `<span class="stock-badge">${Number(product.stock)} · Low</span>` : Number(product.stock)}</td>
          <td>${money(product.cost)}</td>
          <td><strong>${money(product.price)}</strong></td>
          <td class="table-actions">
            <button class="text-button" data-action="edit-product" data-id="${esc(product.id)}">Edit</button>
            <button class="text-button danger-text" data-action="delete-product" data-id="${esc(product.id)}">Delete</button>
          </td>
        </tr>`;
    }).join("");
  }

  function salesTable(sales) {
    if (!sales.length) return `<p class="empty-state">No sales recorded yet.</p>`;

    return `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Payment</th><th>Total</th><th></th></tr></thead>
          <tbody>
            ${sales.map(sale => {
              const customer = state.customers.find(item => item.id === sale.customer_id);
              return `
                <tr>
                  <td><strong>${esc(sale.invoice_number)}</strong></td>
                  <td>${esc(formatDate(sale.created_at))}</td>
                  <td>${esc(customer?.name || "Walk-in")}</td>
                  <td>${esc(paymentLabel(sale.payment_method))}</td>
                  <td><strong>${money(sale.subtotal)}</strong></td>
                  <td><button class="text-button" data-action="open-invoice" data-id="${esc(sale.id)}">View / print</button></td>
                </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`;
  }

  function renderSales() {
    const query = state.salesSearch.trim().toLowerCase();
    const filtered = state.sales.filter(sale => {
      const customer = state.customers.find(item => item.id === sale.customer_id);
      return `${sale.invoice_number} ${sale.payment_method} ${customer?.name || ""} ${sale.created_at}`
        .toLowerCase().includes(query);
    });

    const today = salesForToday();
    const todayRevenue = today.reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);

    return `
      <div class="page-heading">
        <div><p class="eyebrow">TRANSACTIONS</p><h1>Sales</h1>
          <p class="muted">Review sales and reprint A4 invoices.</p></div>
      </div>

      <section class="stat-grid stat-grid-small">
        <article class="stat-card"><span>Sales today</span><strong>${today.length}</strong></article>
        <article class="stat-card"><span>Revenue today</span><strong>${money(todayRevenue)}</strong></article>
      </section>

      <article class="panel">
        <input class="search-input" data-search="sales" type="search"
          placeholder="Search invoice or customer…" value="${esc(state.salesSearch)}">
        ${salesTable(filtered.slice(0, 500))}
        <p class="muted table-note">Showing up to 500 matching transactions.</p>
      </article>`;
  }

  function customerSummary(customerId) {
    const customerSales = state.sales.filter(sale => sale.customer_id === customerId);
    const payments = state.creditPayments.filter(payment => payment.customer_id === customerId);
    const customerCredits = state.credits.filter(credit => credit.customer_id === customerId);

    const purchases = customerSales.reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);
    const immediatePayments = customerSales
      .filter(sale => sale.payment_method !== "credit")
      .reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);
    const creditPayments = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const outstanding = customerCredits.reduce((sum, credit) => sum + Number(credit.balance || 0), 0);

    return {
      purchases,
      payments: immediatePayments + creditPayments,
      creditPayments: creditPayments,
      outstanding,
      sales: customerSales,
      customerCredits,
      paymentRecords: payments
    };
  }

  function renderCustomers() {
    const query = state.customerSearch.trim().toLowerCase();
    const customers = state.customers.filter(customer =>
      `${customer.name} ${customer.phone} ${customer.address}`.toLowerCase().includes(query)
    );

    return `
      <div class="page-heading">
        <div><p class="eyebrow">CUSTOMER RECORDS</p><h1>Customers</h1>
          <p class="muted">View customer details, purchases, payments, and balances.</p></div>
        <button class="button button-primary" data-action="new-customer">＋ Add customer</button>
      </div>

      <article class="panel">
        <input class="search-input" data-search="customers" type="search"
          placeholder="Search name, phone, or address…" value="${esc(state.customerSearch)}">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Customer</th><th>Phone</th><th>Total purchases</th><th>Total payments</th><th>Credit balance</th><th>Actions</th></tr></thead>
            <tbody id="customer-rows">
              ${customers.length ? customers.map(customer => {
                const summary = customerSummary(customer.id);
                return `
                  <tr>
                    <td><strong>${esc(customer.name)}</strong><small>${esc(customer.address || "")}</small></td>
                    <td>${esc(customer.phone || "—")}</td>
                    <td>${money(summary.purchases)}</td>
                    <td>${money(summary.payments)}</td>
                    <td><strong>${money(summary.outstanding)}</strong></td>
                    <td class="table-actions">
                      <button class="text-button" data-action="view-customer" data-id="${esc(customer.id)}">History</button>
                      <button class="text-button" data-action="edit-customer" data-id="${esc(customer.id)}">Edit</button>
                    </td>
                  </tr>`;
              }).join("") : `<tr><td colspan="6" class="table-empty">No customers found. Add a customer to get started.</td></tr>`}
            </tbody>
          </table>
        </div>
      </article>`;
  }

  function renderCustomerDetailModal(customerId) {
    const customer = state.customers.find(item => item.id === customerId);
    if (!customer) {
      return `<section class="modal"><p>Customer not found.</p><button class="button button-light" data-action="close-modal">Close</button></section>`;
    }

    const summary = customerSummary(customerId);
    const events = [
      ...summary.sales.map(sale => ({
        date: sale.created_at,
        type: `Sale · ${sale.invoice_number}`,
        method: paymentLabel(sale.payment_method),
        amount: Number(sale.subtotal || 0),
        saleId: sale.id
      })),
      ...summary.paymentRecords.map(payment => ({
        date: payment.payment_date,
        type: "Credit payment",
        method: paymentLabel(payment.payment_method),
        amount: Number(payment.amount || 0),
        paymentId: payment.id
      }))
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    return `
      <section class="modal modal-wide" role="dialog" aria-modal="true">
        <div class="modal-heading">
          <div>
            <h2>${esc(customer.name)}</h2>
            <p class="muted">${esc(customer.phone || "No phone")} · ${esc(customer.address || "No address")}</p>
          </div>
          <button class="icon-button" aria-label="Close" data-action="close-modal">×</button>
        </div>

        <div class="customer-stat-grid">
          <div><span>Total purchases</span><strong>${money(summary.purchases)}</strong></div>
          <div><span>Total payments received</span><strong>${money(summary.payments)}</strong></div>
          <div><span>Credit payments</span><strong>${money(summary.creditPayments)}</strong></div>
          <div><span>Outstanding balance</span><strong>${money(summary.outstanding)}</strong></div>
        </div>

        <div class="modal-actions modal-actions-between">
          <button class="button button-light" data-action="edit-customer" data-id="${esc(customer.id)}">Edit customer</button>
          ${summary.outstanding > 0
            ? `<button class="button button-primary" data-action="open-credit-payment" data-id="${esc(customer.id)}">Record credit payment</button>`
            : ""}
        </div>

        <h3 class="section-subheading">Credit accounts</h3>
        ${simpleTable(
          ["Invoice", "Credit date", "Due date", "Original", "Balance"],
          summary.customerCredits.map(credit => {
            const sale = state.sales.find(item => item.id === credit.sale_id);
            return [
              sale?.invoice_number || "Credit sale",
              formatDateOnly(credit.credit_date),
              formatDateOnly(credit.due_date),
              money(credit.original_amount),
              money(credit.balance)
            ];
          }),
          "This customer has no credit accounts."
        )}

        <h3 class="section-subheading">Customer transaction history</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Transaction</th><th>Payment</th><th>Amount</th><th></th></tr></thead>
            <tbody>
              ${events.length ? events.map(event => `
                <tr>
                  <td>${esc(formatDate(event.date))}</td>
                  <td>${esc(event.type)}</td>
                  <td>${esc(event.method)}</td>
                  <td><strong>${money(event.amount)}</strong></td>
                  <td>${event.saleId
                    ? `<button class="text-button" data-action="open-invoice" data-id="${esc(event.saleId)}">Invoice</button>`
                    : "—"}</td>
                </tr>
              `).join("") : `<tr><td colspan="5" class="table-empty">No transactions recorded for this customer.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>`;
  }

  function creditStatus(credit) {
    if (Number(credit.balance) <= 0) return "Paid";
    if (credit.due_date < todayKey()) return "Overdue";
    if (credit.due_date <= addDaysToKey(todayKey(), 7)) return "Due soon";
    return "Open";
  }

  function renderCredit() {
    const openCredits = state.credits.filter(credit => Number(credit.balance) > 0);
    const overdue = openCredits.filter(credit => credit.due_date < todayKey());
    const upcoming = openCredits.filter(credit =>
      credit.due_date >= todayKey() && credit.due_date <= addDaysToKey(todayKey(), 7)
    );

    return `
      <div class="page-heading">
        <div><p class="eyebrow">CREDIT & DEBT</p><h1>Credit management</h1>
          <p class="muted">Track customer balances, due dates, overdue accounts, and payments.</p></div>
      </div>

      <section class="stat-grid">
        <article class="stat-card"><span>Total outstanding</span><strong>${money(totalOutstanding())}</strong><small>Across all customers</small></article>
        <article class="stat-card"><span>Open credit accounts</span><strong>${openCredits.length}</strong><small>Unpaid or partly paid</small></article>
        <article class="stat-card"><span>Overdue accounts</span><strong>${overdue.length}</strong><small>Past their due date</small></article>
        <article class="stat-card"><span>Due in 7 days</span><strong>${upcoming.length}</strong><small>Upcoming reminders</small></article>
      </section>

      <article class="panel">
        <div class="panel-heading">
          <div><h2>Credit accounts</h2><p class="muted">Payments can be allocated automatically or manually.</p></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Customer</th><th>Invoice</th><th>Credit date</th><th>Due date</th><th>Original</th><th>Balance</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${state.credits.length ? state.credits.map(credit => {
                const customer = state.customers.find(item => item.id === credit.customer_id);
                const sale = state.sales.find(item => item.id === credit.sale_id);
                const status = creditStatus(credit);
                return `
                  <tr>
                    <td><strong>${esc(customer?.name || "Unknown customer")}</strong><small>${esc(customer?.phone || "")}</small></td>
                    <td>${esc(sale?.invoice_number || "—")}</td>
                    <td>${esc(formatDateOnly(credit.credit_date))}</td>
                    <td>${esc(formatDateOnly(credit.due_date))}</td>
                    <td>${money(credit.original_amount)}</td>
                    <td><strong>${money(credit.balance)}</strong></td>
                    <td><span class="credit-status ${status.toLowerCase().replace(" ", "-")}">${esc(status)}</span></td>
                    <td>${Number(credit.balance) > 0
                      ? `<button class="text-button" data-action="open-credit-payment" data-id="${esc(credit.customer_id)}">Record payment</button>`
                      : "—"}</td>
                  </tr>`;
              }).join("") : `<tr><td colspan="8" class="table-empty">No credit sales recorded yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </article>

      <article class="panel">
        <div class="panel-heading">
          <div><h2>Credit payment history</h2><p class="muted">Payments received against customer balances.</p></div>
        </div>
        ${simpleTable(
          ["Date", "Customer", "Method", "Allocation", "Amount", "Note"],
          state.creditPayments.map(payment => {
            const customer = state.customers.find(item => item.id === payment.customer_id);
            return [
              formatDateOnly(payment.payment_date),
              customer?.name || "Unknown customer",
              paymentLabel(payment.payment_method),
              payment.allocation_mode === "auto" ? "Automatic" : "Manual",
              money(payment.amount),
              payment.note || "—"
            ];
          }),
          "No credit payments recorded yet."
        )}
      </article>`;
  }

  function renderExpenses() {
    const query = state.expenseSearch.trim().toLowerCase();
    const expenses = state.expenses.filter(expense => {
      const category = state.categories.find(item => item.id === expense.category_id);
      return `${expense.description} ${expense.notes} ${category?.name || ""} ${expense.expense_date}`
        .toLowerCase().includes(query);
    });

    const month = todayKey().slice(0, 7);
    const thisMonth = state.expenses
      .filter(expense => String(expense.expense_date).slice(0, 7) === month)
      .reduce((sum, expense) => sum + Number(expense.amount || 0), 0);

    return `
      <div class="page-heading">
        <div><p class="eyebrow">SHOP COSTS</p><h1>Expenses</h1>
          <p class="muted">Record and review business expenses.</p></div>
        <div class="heading-actions">
          <button class="button button-light" data-action="new-category">＋ Category</button>
          <button class="button button-primary" data-action="new-expense">＋ Add expense</button>
        </div>
      </div>

      <section class="stat-grid stat-grid-small">
        <article class="stat-card"><span>Expenses this month</span><strong>${money(thisMonth)}</strong></article>
        <article class="stat-card"><span>Expense records</span><strong>${state.expenses.length}</strong></article>
      </section>

      <article class="panel">
        <input class="search-input" data-search="expenses" type="search"
          placeholder="Search category, description, or date…" value="${esc(state.expenseSearch)}">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Payment</th><th>Amount</th><th></th></tr></thead>
            <tbody id="expense-rows">
              ${expenses.length ? expenses.map(expense => {
                const category = state.categories.find(item => item.id === expense.category_id);
                return `
                  <tr>
                    <td>${esc(formatDateOnly(expense.expense_date))}</td>
                    <td>${esc(category?.name || "—")}</td>
                    <td>${esc(expense.description || "—")}<small>${esc(expense.notes || "")}</small></td>
                    <td>${esc(paymentLabel(expense.payment_method))}</td>
                    <td><strong>${money(expense.amount)}</strong></td>
                    <td><button class="text-button danger-text" data-action="delete-expense" data-id="${esc(expense.id)}">Delete</button></td>
                  </tr>`;
              }).join("") : `<tr><td colspan="6" class="table-empty">No expenses found.</td></tr>`}
            </tbody>
          </table>
        </div>
      </article>`;
  }

  function reportRange() {
    const [year, month, day] = String(state.reportDate || todayKey()).split("-").map(Number);
    const selected = new Date(year, month - 1, day);
    let start;
    let end;

    if (state.reportPeriod === "day") {
      start = new Date(year, month - 1, day);
      end = new Date(year, month - 1, day);
    } else if (state.reportPeriod === "week") {
      const mondayOffset = (selected.getDay() + 6) % 7;
      start = new Date(year, month - 1, day - mondayOffset);
      end = new Date(start);
      end.setDate(end.getDate() + 6);
    } else if (state.reportPeriod === "year") {
      start = new Date(year, 0, 1);
      end = new Date(year, 11, 31);
    } else {
      start = new Date(year, month - 1, 1);
      end = new Date(year, month, 0);
    }

    return {
      startKey: dateToKey(start),
      endKey: dateToKey(end),
      label: `${formatDateOnly(dateToKey(start))} – ${formatDateOnly(dateToKey(end))}`
    };
  }

  function buildReport() {
    const range = reportRange();
    const inRange = key => key >= range.startKey && key <= range.endKey;

    const sales = state.sales.filter(sale => inRange(localDateKey(sale.created_at)));
    const saleIds = new Set(sales.map(sale => sale.id));
    const saleItems = state.saleItems.filter(item => saleIds.has(item.sale_id));
    const expenses = state.expenses.filter(expense => inRange(String(expense.expense_date).slice(0, 10)));
    const creditPayments = state.creditPayments.filter(
      payment => inRange(String(payment.payment_date).slice(0, 10))
    );

    const revenue = sales.reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);
    const costOfGoods = saleItems.reduce(
      (sum, item) => sum + Number(item.unit_cost || 0) * Number(item.quantity || 0),
      0
    );
    const grossProfit = saleItems.reduce(
      (sum, item) => sum + Number(item.line_total || 0) -
        Number(item.unit_cost || 0) * Number(item.quantity || 0),
      0
    );
    const expenseTotal = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    const netProfit = grossProfit - expenseTotal;
    const creditSales = sales
      .filter(sale => sale.payment_method === "credit")
      .reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);
    const paymentsReceived = creditPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

    const productMap = new Map();
    for (const item of saleItems) {
      const key = item.product_id || `${item.product_name}:${item.part_number}`;
      const row = productMap.get(key) || {
        name: item.product_name,
        partNumber: item.part_number || "",
        quantity: 0,
        sales: 0,
        cost: 0,
        profit: 0
      };
      row.quantity += Number(item.quantity || 0);
      row.sales += Number(item.line_total || 0);
      row.cost += Number(item.unit_cost || 0) * Number(item.quantity || 0);
      row.profit += Number(item.line_total || 0) -
        Number(item.unit_cost || 0) * Number(item.quantity || 0);
      productMap.set(key, row);
    }
    const productRows = [...productMap.values()].sort((a, b) => b.sales - a.sales);

    const customerMap = new Map();
    for (const sale of sales) {
      const customer = state.customers.find(item => item.id === sale.customer_id);
      const key = sale.customer_id || "walk-in";
      const row = customerMap.get(key) || {
        name: customer?.name || "Walk-in",
        phone: customer?.phone || "",
        purchases: 0,
        transactions: 0
      };
      row.purchases += Number(sale.subtotal || 0);
      row.transactions += 1;
      customerMap.set(key, row);
    }
    const customerRows = [...customerMap.values()].sort((a, b) => b.purchases - a.purchases);

    const categoryMap = new Map();
    for (const expense of expenses) {
      const category = state.categories.find(item => item.id === expense.category_id);
      const name = category?.name || "Other";
      categoryMap.set(name, (categoryMap.get(name) || 0) + Number(expense.amount || 0));
    }

    const paymentMap = new Map();
    for (const sale of sales) {
      const method = paymentLabel(sale.payment_method);
      paymentMap.set(method, (paymentMap.get(method) || 0) + Number(sale.subtotal || 0));
    }

    const outstanding = totalOutstanding();
    const overdue = state.credits.filter(
      credit => Number(credit.balance) > 0 && credit.due_date < todayKey()
    );
    const reportCredits = state.credits.filter(credit =>
      String(credit.credit_date).slice(0, 10) >= range.startKey &&
      String(credit.credit_date).slice(0, 10) <= range.endKey ||
      Number(credit.balance) > 0
    );

    return {
      range,
      sales,
      saleItems,
      expenses,
      creditPayments,
      revenue,
      costOfGoods,
      grossProfit,
      expenseTotal,
      netProfit,
      creditSales,
      paymentsReceived,
      outstanding,
      overdue,
      productRows,
      customerRows,
      categoryRows: [...categoryMap.entries()].map(([name, amount]) => ({ name, amount })),
      paymentRows: [...paymentMap.entries()].map(([method, amount]) => ({ method, amount })),
      reportCredits
    };
  }

  function renderReports() {
    const report = buildReport();

    const productRows = report.productRows.slice(0, 100).map(row => [
      row.name, row.partNumber || "—", row.quantity, money(row.sales), money(row.cost), money(row.profit)
    ]);

    const customerRows = report.customerRows.slice(0, 100).map(row => [
      row.name, row.phone || "—", row.transactions, money(row.purchases)
    ]);

    const expenseRows = report.expenses.slice(0, 200).map(expense => {
      const category = state.categories.find(item => item.id === expense.category_id);
      return [
        formatDateOnly(expense.expense_date),
        category?.name || "Other",
        expense.description || "—",
        paymentLabel(expense.payment_method),
        money(expense.amount)
      ];
    });

    const paymentRows = report.paymentRows.map(row => [row.method, money(row.amount)]);
    const creditRows = report.reportCredits.slice(0, 200).map(credit => {
      const customer = state.customers.find(item => item.id === credit.customer_id);
      const sale = state.sales.find(item => item.id === credit.sale_id);
      return [
        customer?.name || "Unknown customer",
        sale?.invoice_number || "—",
        formatDateOnly(credit.credit_date),
        formatDateOnly(credit.due_date),
        creditStatus(credit),
        money(credit.original_amount),
        money(credit.balance)
      ];
    });

    const stockRows = state.products.slice(0, 200).map(product => [
      product.name,
      product.part_number || "—",
      product.rack_location || "Not set",
      Number(product.stock),
      Number(product.low_stock_threshold),
      money(product.cost),
      money(product.price)
    ]);

    return `
      <div class="page-heading">
        <div><p class="eyebrow">BUSINESS PERFORMANCE</p><h1>Reports & analytics</h1>
          <p class="muted">Sales, profit, expenses, customers, credit, and stock.</p></div>
        <div class="heading-actions no-print">
          <button class="button button-light" data-action="print-report">Print / PDF</button>
          <button class="button button-primary" data-action="export-excel">Export Excel</button>
        </div>
      </div>

      <section class="report-controls no-print">
        <label>Report period
          <select id="report-period">
            <option value="day" ${state.reportPeriod === "day" ? "selected" : ""}>Daily</option>
            <option value="week" ${state.reportPeriod === "week" ? "selected" : ""}>Weekly</option>
            <option value="month" ${state.reportPeriod === "month" ? "selected" : ""}>Monthly</option>
            <option value="year" ${state.reportPeriod === "year" ? "selected" : ""}>Yearly</option>
          </select>
        </label>
        <label>Choose a date in the period
          <input id="report-date" type="date" value="${esc(state.reportDate)}">
        </label>
      </section>

      <div id="report-print-area">
        <div class="report-print-heading">
          <h2>Spare Parts Shop Report</h2>
          <p>${esc(report.range.label)} · LKR · No tax/VAT</p>
        </div>

        <section class="stat-grid">
          <article class="stat-card"><span>Sales</span><strong>${report.sales.length}</strong><small>${money(report.revenue)} revenue</small></article>
          <article class="stat-card"><span>Cost of goods</span><strong>${money(report.costOfGoods)}</strong><small>Based on saved part costs</small></article>
          <article class="stat-card"><span>Gross profit</span><strong>${money(report.grossProfit)}</strong><small>Before expenses</small></article>
          <article class="stat-card"><span>Expenses</span><strong>${money(report.expenseTotal)}</strong><small>For selected period</small></article>
        </section>

        <section class="stat-grid stat-grid-small">
          <article class="stat-card"><span>Net profit estimate</span><strong>${money(report.netProfit)}</strong><small>Gross profit minus expenses</small></article>
          <article class="stat-card"><span>Credit sales in period</span><strong>${money(report.creditSales)}</strong><small>Credit issued during period</small></article>
          <article class="stat-card"><span>Credit payments received</span><strong>${money(report.paymentsReceived)}</strong><small>Payments received during period</small></article>
          <article class="stat-card"><span>Outstanding credit now</span><strong>${money(report.outstanding)}</strong><small>${report.overdue.length} overdue account(s)</small></article>
        </section>

        <section class="reports-grid">
          <article class="panel">
            <h2>Payment report</h2>
            <p class="muted">Sales totals by payment method.</p>
            ${simpleTable(["Payment method", "Sales amount"], paymentRows, "No sales in this period.")}
          </article>

          <article class="panel">
            <h2>Expense report</h2>
            <p class="muted">Expenses grouped by category.</p>
            ${simpleTable(
              ["Category", "Amount"],
              report.categoryRows.map(row => [row.name, money(row.amount)]),
              "No expenses in this period."
            )}
          </article>

          <article class="panel report-full-width">
            <h2>Product performance</h2>
            <p class="muted">Quantity sold, sales, cost, and gross profit for the selected period.</p>
            ${simpleTable(
              ["Part", "Part number", "Qty sold", "Sales", "Cost", "Gross profit"],
              productRows,
              "No product sales in this period."
            )}
          </article>

          <article class="panel report-full-width">
            <h2>Customer report</h2>
            <p class="muted">Purchases and transaction counts for the selected period.</p>
            ${simpleTable(
              ["Customer", "Phone", "Transactions", "Purchases"],
              customerRows,
              "No customer sales in this period."
            )}
          </article>

          <article class="panel report-full-width">
            <h2>Credit and outstanding debt report</h2>
            <p class="muted">Credit accounts issued during this period and accounts that still have a balance.</p>
            ${simpleTable(
              ["Customer", "Invoice", "Credit date", "Due date", "Status", "Original", "Balance"],
              creditRows,
              "No relevant credit accounts."
            )}
          </article>

          <article class="panel report-full-width">
            <h2>Expense history</h2>
            <p class="muted">Individual expenses recorded for the selected period.</p>
            ${simpleTable(
              ["Date", "Category", "Description", "Payment", "Amount"],
              expenseRows,
              "No expenses in this period."
            )}
          </article>

          <article class="panel report-full-width">
            <h2>Current stock report</h2>
            <p class="muted">Current quantities and rack locations. Showing up to 200 parts.</p>
            ${simpleTable(
              ["Part", "Part number", "Rack", "Stock", "Low-stock level", "Cost", "Price"],
              stockRows,
              "No parts in inventory."
            )}
          </article>
        </section>
      </div>`;
  }

  function renderSettings() {
    return `
      <div class="page-heading">
        <div><p class="eyebrow">SHOP DETAILS</p><h1>Settings</h1>
          <p class="muted">These details appear on new invoices.</p></div>
      </div>

      <article class="panel settings-panel">
        <form data-form="settings" class="settings-form">
          <label>Shop name
            <input name="shop_name" maxlength="120" required value="${esc(state.settings.shop_name)}">
          </label>
          <label>Address
            <textarea name="address" rows="3" maxlength="500">${esc(state.settings.address)}</textarea>
          </label>
          <label>Phone number
            <input name="phone" maxlength="60" value="${esc(state.settings.phone)}">
          </label>
          <div class="info-banner">Prices use LKR. This POS does not add tax or VAT.</div>
          <button class="button button-primary" type="submit">Save shop details</button>
        </form>
      </article>`;
  }

  function renderModal() {
    if (!state.modal) return "";

    let content = "";

    switch (state.modal.type) {
      case "product": content = renderProductModal(); break;
      case "customer": content = renderCustomerFormModal(); break;
      case "customerDetail": return `<div class="modal-backdrop">${renderCustomerDetailModal(state.modal.customerId)}</div>`;
      case "creditPayment": content = renderCreditPaymentModal(); break;
      case "expense": content = renderExpenseModal(); break;
      case "category": content = renderCategoryModal(); break;
      default: return "";
    }

    return `<div class="modal-backdrop">${content}</div>`;
  }

  function renderProductModal() {
    const product = state.modal.product;

    return `
      <section class="modal" role="dialog" aria-modal="true">
        <div class="modal-heading">
          <div><h2>${product ? "Edit part" : "Add a part"}</h2>
            <p class="muted">Enter part, rack, price, and stock details.</p></div>
          <button class="icon-button" aria-label="Close" data-action="close-modal">×</button>
        </div>

        <form data-form="product" class="product-form">
          <label>Part name
            <input name="name" required maxlength="160" value="${esc(product?.name || "")}">
          </label>

          <div class="form-grid">
            <label>Part number
              <input name="part_number" maxlength="100" value="${esc(product?.part_number || "")}">
            </label>
            <label>Brand
              <input name="brand" maxlength="100" value="${esc(product?.brand || "")}">
            </label>
          </div>

          <label>Vehicle fitment / notes
            <input name="fitment" maxlength="250" value="${esc(product?.fitment || "")}">
          </label>

          <label>Rack / shelf location
            <input name="rack_location" maxlength="120" placeholder="Example: Rack A-03"
              value="${esc(product?.rack_location || "")}">
          </label>

          <div class="form-grid">
            <label>Cost (LKR)
              <input name="cost" type="number" min="0" step="0.01" required value="${esc(product?.cost ?? 0)}">
            </label>
            <label>Selling price (LKR)
              <input name="price" type="number" min="0" step="0.01" required value="${esc(product?.price ?? 0)}">
            </label>
          </div>

          <div class="form-grid">
            <label>Stock quantity
              <input name="stock" type="number" min="0" step="1" required value="${esc(product?.stock ?? 0)}">
            </label>
            <label>Low-stock alert at
              <input name="low_stock_threshold" type="number" min="0" step="1" required
                value="${esc(product?.low_stock_threshold ?? 5)}">
            </label>
          </div>

          <div class="modal-actions">
            <button class="button button-light" type="button" data-action="close-modal">Cancel</button>
            <button class="button button-primary" type="submit">${product ? "Save changes" : "Add part"}</button>
          </div>
        </form>
      </section>`;
  }

  function renderCustomerFormModal() {
    const customer = state.modal.customer;

    return `
      <section class="modal" role="dialog" aria-modal="true">
        <div class="modal-heading">
          <div><h2>${customer ? "Edit customer" : "Add customer"}</h2>
            <p class="muted">Customer details are used for sales and credit tracking.</p></div>
          <button class="icon-button" aria-label="Close" data-action="close-modal">×</button>
        </div>

        <form data-form="customer" class="product-form">
          <label>Customer name
            <input name="name" maxlength="160" required value="${esc(customer?.name || "")}">
          </label>
          <label>Phone number
            <input name="phone" maxlength="60" value="${esc(customer?.phone || "")}">
          </label>
          <label>Address
            <textarea name="address" maxlength="500" rows="3">${esc(customer?.address || "")}</textarea>
          </label>
          <div class="modal-actions">
            <button class="button button-light" type="button" data-action="close-modal">Cancel</button>
            <button class="button button-primary" type="submit">${customer ? "Save changes" : "Add customer"}</button>
          </div>
        </form>
      </section>`;
  }

  function renderCreditPaymentModal() {
    const customer = state.customers.find(item => item.id === state.modal.customerId);
    const credits = state.credits
      .filter(credit => credit.customer_id === state.modal.customerId && Number(credit.balance) > 0)
      .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));

    if (!customer) {
      return `<section class="modal"><p>Customer not found.</p><button class="button button-light" data-action="close-modal">Close</button></section>`;
    }

    const mode = state.modal.mode || "auto";

    return `
      <section class="modal modal-wide" role="dialog" aria-modal="true">
        <div class="modal-heading">
          <div><h2>Record credit payment</h2>
            <p class="muted">${esc(customer.name)} · Outstanding ${money(customerSummary(customer.id).outstanding)}</p></div>
          <button class="icon-button" aria-label="Close" data-action="close-modal">×</button>
        </div>

        <form data-form="creditPayment" class="product-form">
          <div class="form-grid">
            <label>Payment amount (LKR)
              <input id="credit-payment-amount" name="amount" type="number" min="0.01" step="0.01" required
                value="${esc(state.modal.amount || "")}">
            </label>
            <label>Payment date
              <input name="payment_date" type="date" required value="${esc(state.modal.paymentDate || todayKey())}">
            </label>
          </div>

          <div class="form-grid">
            <label>Payment method
              <select name="payment_method">
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>Allocation method
              <select name="allocation_mode">
                <option value="auto" ${mode === "auto" ? "selected" : ""}>Automatic — oldest due first</option>
                <option value="manual" ${mode === "manual" ? "selected" : ""}>Manual — choose credit accounts</option>
              </select>
            </label>
          </div>

          ${mode === "manual" ? `
            <div class="allocation-list">
              <p class="muted">Enter how much of this payment to apply to each account. The amounts must add up to the payment amount.</p>
              ${credits.length ? credits.map(credit => {
                const sale = state.sales.find(item => item.id === credit.sale_id);
                const value = state.modal.allocations?.[credit.id] || "";
                return `
                  <label class="allocation-row">
                    <span>
                      <strong>${esc(sale?.invoice_number || "Credit sale")}</strong>
                      <small>Due ${esc(formatDateOnly(credit.due_date))} · Balance ${money(credit.balance)}</small>
                    </span>
                    <input data-allocation-credit="${esc(credit.id)}"
                      name="allocation_${esc(credit.id)}" type="number" min="0" max="${Number(credit.balance)}"
                      step="0.01" value="${esc(value)}" placeholder="0.00">
                  </label>`;
              }).join("") : `<p class="empty-state">No outstanding credit accounts.</p>`}
            </div>
          ` : `
            <div class="info-banner">
              Automatic allocation pays the oldest outstanding credit first.
            </div>
          `}

          <label>Note (optional)
            <input name="note" maxlength="250" value="${esc(state.modal.note || "")}">
          </label>

          <div class="modal-actions">
            <button class="button button-light" type="button" data-action="close-modal">Cancel</button>
            <button class="button button-primary" type="submit" ${credits.length ? "" : "disabled"}>Save payment</button>
          </div>
        </form>
      </section>`;
  }

  function renderExpenseModal() {
    return `
      <section class="modal" role="dialog" aria-modal="true">
        <div class="modal-heading">
          <div><h2>Add business expense</h2><p class="muted">Record the category, date, and amount.</p></div>
          <button class="icon-button" aria-label="Close" data-action="close-modal">×</button>
        </div>

        <form data-form="expense" class="product-form">
          <label>Category
            <select name="category_id" required>
              ${state.categories.map(category => `
                <option value="${esc(category.id)}">${esc(category.name)}</option>
              `).join("")}
            </select>
          </label>
          ${state.categories.length ? "" : `<p class="muted">Add an expense category first.</p>`}

          <label>Description
            <input name="description" maxlength="250" placeholder="Example: Shop electricity bill">
          </label>

          <div class="form-grid">
            <label>Amount (LKR)
              <input name="amount" type="number" min="0.01" step="0.01" required>
            </label>
            <label>Expense date
              <input name="expense_date" type="date" required value="${todayKey()}">
            </label>
          </div>

          <label>Payment method
            <select name="payment_method">
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label>Notes (optional)
            <textarea name="notes" maxlength="500" rows="2"></textarea>
          </label>

          <div class="modal-actions">
            <button class="button button-light" type="button" data-action="close-modal">Cancel</button>
            <button class="button button-primary" type="submit" ${state.categories.length ? "" : "disabled"}>Save expense</button>
          </div>
        </form>
      </section>`;
  }

  function renderCategoryModal() {
    return `
      <section class="modal" role="dialog" aria-modal="true">
        <div class="modal-heading">
          <div><h2>Add expense category</h2><p class="muted">Examples: Rent, Utilities, Transport.</p></div>
          <button class="icon-button" aria-label="Close" data-action="close-modal">×</button>
        </div>

        <form data-form="category" class="product-form">
          <label>Category name
            <input name="name" maxlength="100" required placeholder="Example: Shop maintenance">
          </label>
          <div class="modal-actions">
            <button class="button button-light" type="button" data-action="close-modal">Cancel</button>
            <button class="button button-primary" type="submit">Add category</button>
          </div>
        </form>
      </section>`;
  }

  async function fetchInvoice(id) {
    const [saleResult, itemsResult, creditResult] = await Promise.all([
      supabase.from("sales").select("*").eq("id", id).single(),
      supabase.from("sale_items").select("*").eq("sale_id", id),
      supabase.from("customer_credits").select("*").eq("sale_id", id).maybeSingle()
    ]);

    if (saleResult.error) throw saleResult.error;
    if (itemsResult.error) throw itemsResult.error;
    if (creditResult.error) throw creditResult.error;

    return {
      sale: saleResult.data,
      items: itemsResult.data || [],
      credit: creditResult.data
    };
  }

  function renderInvoice() {
    const sale = state.invoice.sale;
    const items = state.invoice.items || [];
    const credit = state.invoice.credit;
    const customer = state.customers.find(item => item.id === sale.customer_id);
    const shopName = sale.shop_name || state.settings.shop_name || "Spare Parts Shop";

    return `
      <main class="invoice-view">
        <div class="invoice-toolbar">
          <button class="button button-light" data-action="close-invoice">Close</button>
          <button class="button button-primary" data-action="print-invoice">Print A4 invoice</button>
        </div>

        <article class="invoice-print">
          <header class="invoice-header">
            <div>
              <h1>${esc(shopName)}</h1>
              ${sale.shop_address ? `<p>${esc(sale.shop_address)}</p>` : ""}
              ${sale.shop_phone ? `<p>Phone: ${esc(sale.shop_phone)}</p>` : ""}
            </div>
            <div class="invoice-title">
              <span>INVOICE</span>
              <strong>${esc(sale.invoice_number)}</strong>
            </div>
          </header>

          <div class="invoice-meta">
            <div><span>Date</span><strong>${esc(formatDate(sale.created_at))}</strong></div>
            <div><span>Payment</span><strong>${esc(paymentLabel(sale.payment_method))}</strong></div>
            ${customer ? `<div><span>Customer</span><strong>${esc(customer.name)}${customer.phone ? ` · ${esc(customer.phone)}` : ""}</strong></div>` : ""}
          </div>

          <table class="invoice-table">
            <thead><tr><th>Part</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
            <tbody>
              ${items.map(item => `
                <tr>
                  <td><strong>${esc(item.product_name)}</strong>
                    ${item.part_number ? `<small>Part no: ${esc(item.part_number)}</small>` : ""}
                  </td>
                  <td>${Number(item.quantity)}</td>
                  <td>${money(item.unit_price)}</td>
                  <td>${money(item.line_total)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>

          <section class="invoice-totals">
            <div><span>Subtotal</span><strong>${money(sale.subtotal)}</strong></div>
            <div class="invoice-grand-total"><span>Total</span><strong>${money(sale.subtotal)}</strong></div>

            ${sale.payment_method === "credit" ? `
              <div><span>Paid now</span><strong>${money(0)}</strong></div>
              <div><span>Credit balance</span><strong>${money(credit?.balance ?? sale.subtotal)}</strong></div>
              ${credit ? `<div><span>Payment due</span><strong>${esc(formatDateOnly(credit.due_date))}</strong></div>` : ""}
            ` : `
              <div><span>Amount tendered</span><strong>${money(sale.amount_tendered)}</strong></div>
              <div><span>Change</span><strong>${money(sale.change_due)}</strong></div>
            `}
          </section>

          <footer class="invoice-footer">
            <strong>Thank you for your business.</strong>
            <p>Prices are in LKR. No tax or VAT applied.</p>
          </footer>
        </article>
        <div id="toast" class="toast" role="status"></div>
      </main>`;
  }

  function updateCart(id, change) {
    const product = state.products.find(item => item.id === id);
    if (!product) return;

    const existing = state.cart.find(item => item.product_id === id);
    const current = existing?.quantity || 0;
    const next = current + change;

    if (next > Number(product.stock)) {
      showToast("There is not enough stock for that quantity.", "error");
      return;
    }

    if (next <= 0) {
      state.cart = state.cart.filter(item => item.product_id !== id);
    } else if (existing) {
      existing.quantity = next;
    } else {
      state.cart.push({ product_id: id, quantity: next });
    }

    state.tendered = state.paymentMethod === "credit" ? "0" : cartTotal().toFixed(2);
    render();
  }

  async function saveProduct(form) {
    const values = new FormData(form);
    const name = String(values.get("name") || "").trim();
    const cost = Number(values.get("cost"));
    const price = Number(values.get("price"));
    const stock = Number(values.get("stock"));
    const threshold = Number(values.get("low_stock_threshold"));

    if (!name) throw new Error("Enter a part name.");
    if (![cost, price, stock, threshold].every(Number.isFinite)) {
      throw new Error("Check the numbers entered for this part.");
    }
    if ([cost, price, stock, threshold].some(value => value < 0)) {
      throw new Error("Values cannot be negative.");
    }

    const payload = {
      name,
      part_number: String(values.get("part_number") || "").trim() || null,
      brand: String(values.get("brand") || "").trim(),
      fitment: String(values.get("fitment") || "").trim(),
      rack_location: String(values.get("rack_location") || "").trim(),
      cost,
      price,
      stock,
      low_stock_threshold: threshold,
      updated_at: new Date().toISOString()
    };

    const existing = state.modal?.product;
    const result = existing
      ? await supabase.from("products").update(payload).eq("id", existing.id)
      : await supabase.from("products").insert(payload);

    if (result.error) throw result.error;

    state.modal = null;
    await refreshData();
    showToast(existing ? "Part updated." : "Part added.");
  }

  async function saveCustomer(form) {
    const values = new FormData(form);
    const name = String(values.get("name") || "").trim();

    if (!name) throw new Error("Enter a customer name.");

    const payload = {
      name,
      phone: String(values.get("phone") || "").trim(),
      address: String(values.get("address") || "").trim(),
      updated_at: new Date().toISOString()
    };

    const modal = state.modal;
    const existing = modal?.customer;

    const result = existing
      ? await supabase.from("customers").update(payload).eq("id", existing.id).select("*").single()
      : await supabase.from("customers").insert(payload).select("*").single();

    if (result.error) throw result.error;

    const customerId = result.data.id;

    if (modal?.selectAfterSave) state.posCustomerId = customerId;
    state.modal = modal?.returnToDetail
      ? { type: "customerDetail", customerId }
      : null;

    await refreshData();
    showToast(existing ? "Customer updated." : "Customer added.");
  }

  async function saveSettings(form) {
    const values = new FormData(form);
    const payload = {
      id: 1,
      shop_name: String(values.get("shop_name") || "").trim(),
      address: String(values.get("address") || "").trim(),
      phone: String(values.get("phone") || "").trim(),
      updated_at: new Date().toISOString()
    };

    if (!payload.shop_name) throw new Error("Enter your shop name.");

    const { error } = await supabase.from("shop_settings").upsert(payload, { onConflict: "id" });
    if (error) throw error;

    await refreshData();
    showToast("Shop details saved.");
  }

  async function saveExpense(form) {
    const values = new FormData(form);
    const amount = Number(values.get("amount"));

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Enter an expense amount greater than zero.");
    }

    const payload = {
      category_id: String(values.get("category_id") || ""),
      description: String(values.get("description") || "").trim(),
      amount: roundMoney(amount),
      expense_date: String(values.get("expense_date") || todayKey()),
      payment_method: String(values.get("payment_method") || "cash"),
      notes: String(values.get("notes") || "").trim(),
      created_by: state.session.user.id
    };

    if (!payload.category_id) throw new Error("Choose an expense category.");

    const { error } = await supabase.from("expenses").insert(payload);
    if (error) throw error;

    state.modal = null;
    await refreshData();
    showToast("Expense saved.");
  }

  async function saveCategory(form) {
    const values = new FormData(form);
    const name = String(values.get("name") || "").trim();

    if (!name) throw new Error("Enter a category name.");

    const { error } = await supabase.from("expense_categories").insert({ name });
    if (error) throw error;

    state.modal = null;
    await refreshData();
    showToast("Expense category added.");
  }

  async function saveCreditPayment(form) {
    const values = new FormData(form);
    const customerId = state.modal.customerId;
    const amount = roundMoney(Number(values.get("amount")));
    const mode = String(values.get("allocation_mode") || "auto");
    const allocations = [];

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Enter a payment amount greater than zero.");
    }

    if (mode === "manual") {
      for (const credit of state.credits) {
        if (credit.customer_id !== customerId || Number(credit.balance) <= 0) continue;

        const allocation = roundMoney(Number(values.get(`allocation_${credit.id}`) || 0));
        if (allocation < 0) throw new Error("Allocation amounts cannot be negative.");
        if (allocation > Number(credit.balance)) {
          throw new Error("An allocation is greater than that account’s balance.");
        }
        if (allocation > 0) {
          allocations.push({ credit_id: credit.id, amount: allocation });
        }
      }

      const allocatedCents = allocations.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
      const paymentCents = Math.round(amount * 100);

      if (allocatedCents !== paymentCents) {
        throw new Error("Manual allocations must add up exactly to the payment amount.");
      }
    }

    const { error } = await supabase.rpc("record_credit_payment", {
      p_customer_id: customerId,
      p_amount: amount,
      p_payment_date: String(values.get("payment_date") || todayKey()),
      p_payment_method: String(values.get("payment_method") || "cash"),
      p_allocation_mode: mode,
      p_allocations: allocations,
      p_note: String(values.get("note") || "").trim()
    });

    if (error) throw error;

    state.modal = null;
    await refreshData();
    showToast("Credit payment recorded.");
  }

  async function completeSale(form) {
    if (!state.cart.length) throw new Error("The cart is empty.");

    const values = new FormData(form);
    const method = String(values.get("payment_method") || "cash");
    const customerId = String(values.get("customer_id") || "") || null;
    const total = roundMoney(cartTotal());

    if (method === "credit" && !customerId) {
      throw new Error("Choose a customer for a credit sale.");
    }

    let amountTendered = total;

    if (method === "cash") {
      amountTendered = Number(values.get("amount_tendered"));
      if (!Number.isFinite(amountTendered) || amountTendered < total) {
        throw new Error("Amount tendered must cover the sale total.");
      }
    } else if (method === "credit") {
      amountTendered = 0;
    }

    const items = state.cart.map(item => ({
      product_id: item.product_id,
      quantity: item.quantity
    }));

    const { data, error } = await supabase.rpc("complete_sale_v2", {
      p_items: items,
      p_amount_tendered: amountTendered,
      p_payment_method: method,
      p_customer_id: customerId,
      p_credit_due_date: method === "credit"
        ? String(values.get("credit_due_date") || state.creditDueDate)
        : null
    });

    if (error) throw error;

    const saleId = typeof data === "string"
      ? data
      : Array.isArray(data)
        ? data[0]
        : data?.complete_sale_v2 || data?.id;

    if (!saleId) throw new Error("Sale was saved, but the invoice ID was not returned.");

    state.cart = [];
    state.tendered = "";
    state.paymentMethod = "cash";
    state.returnView = "pos";

    try {
      await refreshData({ renderAfter: false });
    } catch (refreshError) {
      console.error("Could not refresh shop data:", refreshError);
    }

    try {
      state.invoice = await fetchInvoice(saleId);
      render();
    } catch (invoiceError) {
      state.view = "sales";
      render();
      showToast("Sale completed. Find it in Sales to print the invoice.", "error");
    }
  }

  function updateChangePreview() {
    const node = document.getElementById("change-preview");
    if (!node) return;

    const amount = Number(state.tendered || 0);
    const total = cartTotal();
    const short = amount < total;

    node.textContent = short
      ? `Short by ${money(total - amount)}`
      : `Change due: ${money(amount - total)}`;
    node.classList.toggle("negative", short);
  }

  function customerExportRows(report) {
    return report.customerRows.map(row => ({
      Customer: row.name,
      Phone: row.phone,
      Transactions: row.transactions,
      Purchases_LKR: roundMoney(row.purchases)
    }));
  }

  function productExportRows(report) {
    return report.productRows.map(row => ({
      Part: row.name,
      Part_Number: row.partNumber,
      Quantity_Sold: row.quantity,
      Sales_LKR: roundMoney(row.sales),
      Cost_LKR: roundMoney(row.cost),
      Gross_Profit_LKR: roundMoney(row.profit)
    }));
  }

  function expenseExportRows(report) {
    return report.expenses.map(expense => {
      const category = state.categories.find(item => item.id === expense.category_id);
      return {
        Date: expense.expense_date,
        Category: category?.name || "Other",
        Description: expense.description || "",
        Payment_Method: paymentLabel(expense.payment_method),
        Amount_LKR: roundMoney(expense.amount)
      };
    });
  }

  function creditExportRows(report) {
    return report.reportCredits.map(credit => {
      const customer = state.customers.find(item => item.id === credit.customer_id);
      const sale = state.sales.find(item => item.id === credit.sale_id);
      return {
        Customer: customer?.name || "Unknown customer",
        Invoice: sale?.invoice_number || "",
        Credit_Date: credit.credit_date,
        Due_Date: credit.due_date,
        Status: creditStatus(credit),
        Original_LKR: roundMoney(credit.original_amount),
        Balance_LKR: roundMoney(credit.balance)
      };
    });
  }

  function stockExportRows() {
    return state.products.map(product => ({
      Part: product.name,
      Part_Number: product.part_number || "",
      Rack: product.rack_location || "",
      Stock: Number(product.stock),
      Low_Stock_Level: Number(product.low_stock_threshold),
      Cost_LKR: roundMoney(product.cost),
      Price_LKR: roundMoney(product.price)
    }));
  }

  function paymentExportRows(report) {
    const rows = report.sales.map(sale => {
      const customer = state.customers.find(item => item.id === sale.customer_id);
      return {
        Date: localDateKey(sale.created_at),
        Type: "Sale",
        Customer: customer?.name || "Walk-in",
        Payment_Method: paymentLabel(sale.payment_method),
        Amount_LKR: roundMoney(sale.subtotal)
      };
    });

    for (const payment of report.creditPayments) {
      const customer = state.customers.find(item => item.id === payment.customer_id);
      rows.push({
        Date: payment.payment_date,
        Type: "Credit payment",
        Customer: customer?.name || "Unknown customer",
        Payment_Method: paymentLabel(payment.payment_method),
        Amount_LKR: roundMoney(payment.amount)
      });
    }

    return rows;
  }

  function csvCell(value) {
    return `"${String(value ?? "").replace(/"/g, '""')}"`;
  }

  function downloadCsvFallback(report) {
    const rows = [
      ["Spare Parts POS report", report.range.label],
      [],
      ["Summary"],
      ["Sales count", report.sales.length],
      ["Sales revenue LKR", roundMoney(report.revenue)],
      ["Cost of goods LKR", roundMoney(report.costOfGoods)],
      ["Gross profit LKR", roundMoney(report.grossProfit)],
      ["Expenses LKR", roundMoney(report.expenseTotal)],
      ["Net profit estimate LKR", roundMoney(report.netProfit)],
      ["Credit sales LKR", roundMoney(report.creditSales)],
      ["Credit payments received LKR", roundMoney(report.paymentsReceived)],
      ["Outstanding credit LKR", roundMoney(report.outstanding)],
      [],
      ["Part", "Part number", "Quantity sold", "Sales LKR", "Cost LKR", "Gross profit LKR"],
      ...report.productRows.map(row => [
        row.name, row.partNumber, row.quantity, roundMoney(row.sales), roundMoney(row.cost), roundMoney(row.profit)
      ])
    ];

    const csv = "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `spare-parts-report-${report.range.startKey}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function exportExcel() {
    const report = buildReport();

    try {
      const module = await import("https://esm.sh/xlsx@0.18.5");
      const XLSX = module.default || module;
      const workbook = XLSX.utils.book_new();

      const summary = [
        { Metric: "Period", Value: report.range.label },
        { Metric: "Sales count", Value: report.sales.length },
        { Metric: "Sales revenue (LKR)", Value: roundMoney(report.revenue) },
        { Metric: "Cost of goods (LKR)", Value: roundMoney(report.costOfGoods) },
        { Metric: "Gross profit (LKR)", Value: roundMoney(report.grossProfit) },
        { Metric: "Expenses (LKR)", Value: roundMoney(report.expenseTotal) },
        { Metric: "Net profit estimate (LKR)", Value: roundMoney(report.netProfit) },
        { Metric: "Credit sales (LKR)", Value: roundMoney(report.creditSales) },
        { Metric: "Credit payments received (LKR)", Value: roundMoney(report.paymentsReceived) },
        { Metric: "Outstanding credit now (LKR)", Value: roundMoney(report.outstanding) }
      ];

      const salesRows = report.sales.map(sale => {
        const customer = state.customers.find(item => item.id === sale.customer_id);
        return {
          Invoice: sale.invoice_number,
          Date: localDateKey(sale.created_at),
          Customer: customer?.name || "Walk-in",
          Payment_Method: paymentLabel(sale.payment_method),
          Total_LKR: roundMoney(sale.subtotal)
        };
      });

      const addSheet = (name, rows) => {
        const sheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: "No records" }]);
        XLSX.utils.book_append_sheet(workbook, sheet, name);
      };

      addSheet("Summary", summary);
      addSheet("Sales", salesRows);
      addSheet("Products", productExportRows(report));
      addSheet("Customers", customerExportRows(report));
      addSheet("Expenses", expenseExportRows(report));
      addSheet("Credit", creditExportRows(report));
      addSheet("Stock", stockExportRows());
      addSheet("Payments", paymentExportRows(report));

      XLSX.writeFile(workbook, `spare-parts-report-${report.range.startKey}.xlsx`);
      showToast("Excel report downloaded.");
    } catch (error) {
      console.error("Excel export failed:", error);
      downloadCsvFallback(report);
      showToast("Downloaded an Excel-compatible CSV report instead.", "error");
    }
  }

  async function handleClick(event) {
    if (event.target.classList.contains("modal-backdrop")) {
      state.modal = null;
      render();
      return;
    }

    const viewButton = event.target.closest("[data-view]");
    if (viewButton) {
      state.view = viewButton.dataset.view;
      render();
      return;
    }

    const button = event.target.closest("[data-action]");
    if (!button) return;

    const id = button.dataset.id;

    try {
      switch (button.dataset.action) {
        case "logout":
          await supabase.auth.signOut();
          break;

        case "new-product":
          state.modal = { type: "product", product: null };
          render();
          break;

        case "edit-product": {
          const product = state.products.find(item => item.id === id);
          if (product) {
            state.modal = { type: "product", product };
            render();
          }
          break;
        }

        case "delete-product": {
          const product = state.products.find(item => item.id === id);
          if (!product || !confirm(`Delete "${product.name}" from inventory?`)) break;

          const { error } = await supabase.from("products").delete().eq("id", id);
          if (error) throw error;

          state.cart = state.cart.filter(item => item.product_id !== id);
          await refreshData();
          showToast("Part deleted.");
          break;
        }

        case "new-customer":
          state.modal = { type: "customer", customer: null, selectAfterSave: false };
          render();
          break;

        case "new-customer-from-pos":
          state.modal = { type: "customer", customer: null, selectAfterSave: true };
          render();
          break;

        case "edit-customer": {
          const customer = state.customers.find(item => item.id === id);
          if (customer) {
            state.modal = {
              type: "customer",
              customer,
              returnToDetail: state.modal?.type === "customerDetail"
            };
            render();
          }
          break;
        }

        case "view-customer":
          state.modal = { type: "customerDetail", customerId: id };
          render();
          break;

        case "close-modal":
          state.modal = null;
          render();
          break;

        case "add-to-cart":
        case "cart-plus":
          updateCart(id, 1);
          break;

        case "cart-minus":
          updateCart(id, -1);
          break;

        case "cart-remove":
          state.cart = state.cart.filter(item => item.product_id !== id);
          state.tendered = state.paymentMethod === "credit" ? "0" : cartTotal().toFixed(2);
          render();
          break;

        case "clear-cart":
          if (confirm("Clear the current sale?")) {
            state.cart = [];
            state.tendered = "";
            render();
          }
          break;

        case "open-credit-payment":
          state.modal = {
            type: "creditPayment",
            customerId: id,
            mode: "auto",
            amount: "",
            allocations: {}
          };
          render();
          break;

        case "new-expense":
          state.modal = { type: "expense" };
          render();
          break;

        case "new-category":
          state.modal = { type: "category" };
          render();
          break;

        case "delete-expense": {
          const expense = state.expenses.find(item => item.id === id);
          if (!expense || !confirm("Delete this expense record?")) break;

          const { error } = await supabase.from("expenses").delete().eq("id", id);
          if (error) throw error;

          await refreshData();
          showToast("Expense deleted.");
          break;
        }

        case "open-invoice":
          state.returnView = state.view;
          state.invoice = await fetchInvoice(id);
          render();
          break;

        case "close-invoice":
          state.invoice = null;
          state.view = state.returnView;
          render();
          break;

        case "print-invoice":
        case "print-report":
          window.print();
          break;

        case "export-excel":
          await exportExcel();
          break;
      }
    } catch (error) {
      showToast(error.message || "Something went wrong.", "error");
    }
  }

  function handleInput(event) {
    const target = event.target;

    if (target.dataset.search === "catalog") {
      state.catalogSearch = target.value;
      const grid = document.getElementById("product-grid");
      if (grid) grid.innerHTML = productCards();
    } else if (target.dataset.search === "inventory") {
      state.inventorySearch = target.value;
      const rows = document.getElementById("inventory-rows");
      if (rows) rows.innerHTML = inventoryRows();
    } else if (target.dataset.search === "sales") {
      state.salesSearch = target.value;
      const sales = state.sales.filter(sale => {
        const customer = state.customers.find(item => item.id === sale.customer_id);
        return `${sale.invoice_number} ${sale.payment_method} ${customer?.name || ""} ${sale.created_at}`
          .toLowerCase().includes(state.salesSearch.trim().toLowerCase());
      });
      const panel = target.closest(".panel");
      const oldTable = panel?.querySelector(".table-wrap, .empty-state");
      if (oldTable) oldTable.outerHTML = salesTable(sales.slice(0, 500));
    } else if (target.dataset.search === "customers") {
      state.customerSearch = target.value;
      render();
    } else if (target.dataset.search === "expenses") {
      state.expenseSearch = target.value;
      render();
    } else if (target.id === "amount-tendered") {
      state.tendered = target.value;
      updateChangePreview();
    } else if (target.id === "credit-payment-amount" && state.modal) {
      state.modal.amount = target.value;
    } else if (target.dataset.allocationCredit && state.modal) {
      state.modal.allocations = state.modal.allocations || {};
      state.modal.allocations[target.dataset.allocationCredit] = target.value;
    } else if (target.name === "payment_date" && state.modal?.type === "creditPayment") {
      state.modal.paymentDate = target.value;
    } else if (target.name === "note" && state.modal?.type === "creditPayment") {
      state.modal.note = target.value;
    }
  }

  function handleChange(event) {
    const target = event.target;
    const form = target.closest("form");

    if (form?.dataset.form === "checkout" && target.name === "payment_method") {
      state.paymentMethod = target.value;
      state.tendered = target.value === "credit" ? "0" : cartTotal().toFixed(2);
      render();
      return;
    }

    if (form?.dataset.form === "checkout" && target.name === "customer_id") {
      state.posCustomerId = target.value;
      return;
    }

    if (form?.dataset.form === "checkout" && target.name === "credit_due_date") {
      state.creditDueDate = target.value;
      return;
    }

    if (target.id === "report-period") {
      state.reportPeriod = target.value;
      render();
      return;
    }

    if (target.id === "report-date") {
      state.reportDate = target.value || todayKey();
      render();
      return;
    }

    if (form?.dataset.form === "creditPayment" && target.name === "allocation_mode") {
      const values = new FormData(form);
      state.modal.amount = values.get("amount") || "";
      state.modal.paymentDate = values.get("payment_date") || todayKey();
      state.modal.note = values.get("note") || "";
      state.modal.allocations = {};

      for (const credit of state.credits) {
        if (credit.customer_id === state.modal.customerId) {
          state.modal.allocations[credit.id] = values.get(`allocation_${credit.id}`) || "";
        }
      }

      state.modal.mode = target.value;
      render();
    }
  }

  async function handleSubmit(event) {
    const form = event.target.closest("form[data-form]");
    if (!form) return;

    event.preventDefault();

    const submitButton = form.querySelector('button[type="submit"]');
    const oldText = submitButton?.textContent;

    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Please wait…";
    }

    try {
      switch (form.dataset.form) {
        case "login": {
          const values = new FormData(form);
          const { error } = await supabase.auth.signInWithPassword({
            email: String(values.get("email") || "").trim(),
            password: String(values.get("password") || "")
          });
          if (error) throw error;
          break;
        }
        case "product":
          await saveProduct(form);
          break;
        case "customer":
          await saveCustomer(form);
          break;
        case "settings":
          await saveSettings(form);
          break;
        case "checkout":
          await completeSale(form);
          break;
        case "creditPayment":
          await saveCreditPayment(form);
          break;
        case "expense":
          await saveExpense(form);
          break;
        case "category":
          await saveCategory(form);
          break;
      }
    } catch (error) {
      showToast(error.message || "Something went wrong.", "error");
    } finally {
      if (submitButton?.isConnected) {
        submitButton.disabled = false;
        submitButton.textContent = oldText;
      }
    }
  }

  async function boot() {
    supabase.auth.onAuthStateChange((event, session) => {
      state.session = session;

      if (!session) {
        state.products = [];
        state.customers = [];
        state.sales = [];
        state.saleItems = [];
        state.credits = [];
        state.creditPayments = [];
        state.expenses = [];
        state.categories = [];
        state.cart = [];
        state.invoice = null;
        state.loading = false;
        render();
      } else if (event === "SIGNED_IN") {
        state.loading = true;
        render();
        setTimeout(() => {
          refreshData().catch(error => showToast(error.message, "error"));
        }, 0);
      }
    });

    const { data, error } = await supabase.auth.getSession();

    if (error) {
      render();
      showToast(error.message, "error");
      return;
    }

    state.session = data.session;
    render();

    if (state.session) {
      try {
        await refreshData();
      } catch (loadError) {
        showToast(loadError.message, "error");
      }
    }
  }

  boot();
}
