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
        <p>Open <strong>config.js</strong> and add your Supabase project URL and publishable/anon key.</p>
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
    sales: [],
    settings: {
      shop_name: "Spare Parts Shop",
      address: "",
      phone: ""
    },
    cart: [],
    catalogSearch: "",
    inventorySearch: "",
    salesSearch: "",
    paymentMethod: "cash",
    tendered: "",
    modal: null,
    invoice: null,
    returnView: "pos"
  };

  const navItems = [
    ["dashboard", "Dashboard"],
    ["pos", "POS"],
    ["inventory", "Inventory"],
    ["sales", "Sales"],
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
    const amount = Number(value || 0);
    return `LKR ${amount.toLocaleString("en-LK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
  }

  function paymentName(value) {
    return ({ cash: "Cash", card: "Card", other: "Other" })[value] || value || "—";
  }

  function showToast(message, type = "success") {
    const node = document.getElementById("toast");
    if (!node) return;
    node.textContent = message;
    node.className = `toast ${type} show`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("show"), 3500);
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
          <a class="brand" href="#" aria-label="Spare Parts POS home">
            <span class="brand-mark">SP</span>
            <span><strong>Spare Parts POS</strong><small>Shop management</small></span>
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
      case "sales": return renderSales();
      case "settings": return renderSettings();
      default: return renderDashboard();
    }
  }

  function todaySales() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return state.sales.filter(sale => new Date(sale.created_at) >= start);
  }

  function renderDashboard() {
    const today = todaySales();
    const revenue = today.reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);
    const lowStock = state.products.filter(product =>
      Number(product.stock) <= Number(product.low_stock_threshold)
    );
    const stockCost = state.products.reduce(
      (sum, product) => sum + Number(product.cost || 0) * Number(product.stock || 0),
      0
    );

    return `
      <div class="page-heading">
        <div>
          <p class="eyebrow">SHOP OVERVIEW</p>
          <h1>Dashboard</h1>
          <p class="muted">A quick look at today’s sales and stock.</p>
        </div>
        <button class="button button-primary" data-view="pos">＋ New sale</button>
      </div>

      <section class="stat-grid">
        <article class="stat-card"><span>Sales today</span><strong>${today.length}</strong><small>From recent transactions</small></article>
        <article class="stat-card"><span>Revenue today</span><strong>${money(revenue)}</strong><small>No tax or VAT applied</small></article>
        <article class="stat-card"><span>Parts in catalogue</span><strong>${state.products.length}</strong><small>Inventory items</small></article>
        <article class="stat-card"><span>Low-stock parts</span><strong>${lowStock.length}</strong><small>At or below reorder level</small></article>
      </section>

      <section class="dashboard-grid">
        <article class="panel">
          <div class="panel-heading">
            <div><h2>Low stock</h2><p class="muted">Parts that may need reordering</p></div>
            <button class="text-button" data-view="inventory">View inventory</button>
          </div>
          ${lowStock.length ? `
            <div class="low-stock-list">
              ${lowStock.slice(0, 8).map(product => `
                <div class="low-stock-row">
                  <div><strong>${esc(product.name)}</strong><small>${esc(product.part_number || "No part number")}</small></div>
                  <span class="stock-badge">${Number(product.stock)} left</span>
                </div>
              `).join("")}
            </div>
          ` : `<p class="empty-state">No parts are currently at their low-stock level.</p>`}
        </article>

        <article class="panel">
          <div class="panel-heading">
            <div><h2>Stock value at cost</h2><p class="muted">Estimated value of current stock</p></div>
          </div>
          <div class="large-metric">${money(stockCost)}</div>
          <p class="muted">Based on the cost entered for each part.</p>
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
    const amount = state.tendered === "" ? total.toFixed(2) : state.tendered;

    return `
      <div class="page-heading">
        <div>
          <p class="eyebrow">CHECKOUT</p>
          <h1>Point of sale</h1>
          <p class="muted">Search for a part and add it to the cart.</p>
        </div>
        <span class="status-pill">LKR · No tax/VAT</span>
      </div>

      <section class="pos-layout">
        <article class="panel catalogue-panel">
          <div class="panel-heading">
            <div><h2>Parts catalogue</h2><p class="muted">Search by name, part number, brand, or fitment.</p></div>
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
            <label>Payment method
              <select name="payment_method">
                <option value="cash" ${state.paymentMethod === "cash" ? "selected" : ""}>Cash</option>
                <option value="card" ${state.paymentMethod === "card" ? "selected" : ""}>Card</option>
                <option value="other" ${state.paymentMethod === "other" ? "selected" : ""}>Other</option>
              </select>
            </label>
            <label>Amount tendered
              <input id="amount-tendered" type="number" min="0" step="0.01"
                value="${esc(amount)}" ${state.paymentMethod === "cash" ? "" : "disabled"}>
            </label>
            <div id="change-preview" class="change-preview">Change due: ${money(Math.max(0, Number(amount) - total))}</div>
            <button class="button button-primary button-full" type="submit"
              ${state.cart.length ? "" : "disabled"}>Complete sale</button>
          </form>
        </aside>
      </section>`;
  }

  function productCards() {
    const q = state.catalogSearch.trim().toLowerCase();
    const products = state.products.filter(product => {
      const text = `${product.name} ${product.part_number || ""} ${product.brand || ""} ${product.fitment || ""}`.toLowerCase();
      return text.includes(q);
    });

    if (!products.length) {
      return `<div class="empty-state grid-empty">${state.products.length ? "No matching parts found." : "No parts yet. Add parts under Inventory."}</div>`;
    }

    return products.map(product => {
      const quantityInCart = state.cart.find(item => item.product_id === product.id)?.quantity || 0;
      const stock = Number(product.stock);
      const unavailable = stock <= 0 || quantityInCart >= stock;

      return `
        <article class="product-card">
          <div class="product-card-top">
            <div><strong>${esc(product.name)}</strong><small>${esc(product.part_number || "No part number")}</small></div>
            <span class="product-stock ${stock <= Number(product.low_stock_threshold) ? "warning-text" : ""}">${stock} in stock</span>
          </div>
          ${product.brand ? `<div class="product-detail">${esc(product.brand)}</div>` : ""}
          ${product.fitment ? `<div class="product-detail">${esc(product.fitment)}</div>` : ""}
          <div class="product-card-bottom">
            <strong>${money(product.price)}</strong>
            <button class="button button-small ${unavailable ? "button-disabled" : "button-outline"}"
              data-action="add-to-cart" data-id="${esc(product.id)}" ${unavailable ? "disabled" : ""}>
              ${stock <= 0 ? "Out of stock" : quantityInCart >= stock ? "Cart full" : "Add"}
            </button>
          </div>
        </article>`;
    }).join("");
  }

  function cartTotal() {
    return state.cart.reduce((sum, item) => {
      const product = state.products.find(p => p.id === item.product_id);
      return sum + (product ? Number(product.price) * item.quantity : 0);
    }, 0);
  }

  function cartLines() {
    const lines = state.cart.map(item => ({
      item,
      product: state.products.find(product => product.id === item.product_id)
    })).filter(line => line.product);

    if (!lines.length) return `<p class="empty-state">Your cart is empty. Add a part to begin.</p>`;

    return lines.map(({ item, product }) => `
      <div class="cart-line">
        <div class="cart-line-info">
          <strong>${esc(product.name)}</strong>
          <small>${money(product.price)} each</small>
          <small>${esc(product.part_number || "No part number")}</small>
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
    const low = state.products.filter(product =>
      Number(product.stock) <= Number(product.low_stock_threshold)
    ).length;

    return `
      <div class="page-heading">
        <div><p class="eyebrow">PARTS CATALOGUE</p><h1>Inventory</h1>
          <p class="muted">${state.products.length} part(s) · ${low} low on stock</p></div>
        <button class="button button-primary" data-action="new-product">＋ Add part</button>
      </div>
      <article class="panel">
        <input class="search-input inventory-search" data-search="inventory" type="search"
          placeholder="Search name, part number, brand, or fitment…"
          value="${esc(state.inventorySearch)}">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Part</th><th>Brand / fitment</th><th>On hand</th><th>Cost</th><th>Price</th><th>Actions</th></tr></thead>
            <tbody id="inventory-rows">${inventoryRows()}</tbody>
          </table>
        </div>
      </article>`;
  }

  function inventoryRows() {
    const q = state.inventorySearch.trim().toLowerCase();
    const products = state.products.filter(product =>
      `${product.name} ${product.part_number || ""} ${product.brand || ""} ${product.fitment || ""}`
        .toLowerCase().includes(q)
    );

    if (!products.length) {
      return `<tr><td colspan="6" class="table-empty">No parts found. Use “Add part” to create one.</td></tr>`;
    }

    return products.map(product => {
      const low = Number(product.stock) <= Number(product.low_stock_threshold);
      return `
        <tr>
          <td><strong>${esc(product.name)}</strong><small>${esc(product.part_number || "No part number")}</small></td>
          <td>${esc(product.brand || "—")}<small>${esc(product.fitment || "")}</small></td>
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
          <thead><tr><th>Invoice</th><th>Date</th><th>Payment</th><th>Total</th><th></th></tr></thead>
          <tbody>${sales.map(sale => `
            <tr>
              <td><strong>${esc(sale.invoice_number)}</strong></td>
              <td>${esc(formatDate(sale.created_at))}</td>
              <td>${esc(paymentName(sale.payment_method))}</td>
              <td><strong>${money(sale.subtotal)}</strong></td>
              <td><button class="text-button" data-action="open-invoice" data-id="${esc(sale.id)}">View / print</button></td>
            </tr>
          `).join("")}</tbody>
        </table>
      </div>`;
  }

  function renderSales() {
    const today = todaySales();
    const revenue = today.reduce((sum, sale) => sum + Number(sale.subtotal || 0), 0);

    return `
      <div class="page-heading">
        <div><p class="eyebrow">TRANSACTIONS</p><h1>Sales</h1>
          <p class="muted">Review sales and reprint A4 invoices.</p></div>
      </div>
      <section class="stat-grid stat-grid-small">
        <article class="stat-card"><span>Sales today</span><strong>${today.length}</strong></article>
        <article class="stat-card"><span>Revenue today</span><strong>${money(revenue)}</strong></article>
      </section>
      <article class="panel">
        <input class="search-input inventory-search" data-search="sales" type="search"
          placeholder="Search invoice number or payment method…"
          value="${esc(state.salesSearch)}">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Invoice</th><th>Date</th><th>Payment</th><th>Total</th><th></th></tr></thead>
            <tbody id="sales-rows">${salesRows()}</tbody>
          </table>
        </div>
        <p class="muted table-note">Showing up to the latest 500 sales.</p>
      </article>`;
  }

  function salesRows() {
    const q = state.salesSearch.trim().toLowerCase();
    const sales = state.sales.filter(sale =>
      `${sale.invoice_number} ${sale.payment_method} ${sale.created_at}`.toLowerCase().includes(q)
    );

    if (!sales.length) {
      return `<tr><td colspan="5" class="table-empty">No matching sales.</td></tr>`;
    }

    return sales.map(sale => `
      <tr>
        <td><strong>${esc(sale.invoice_number)}</strong></td>
        <td>${esc(formatDate(sale.created_at))}</td>
        <td>${esc(paymentName(sale.payment_method))}</td>
        <td><strong>${money(sale.subtotal)}</strong></td>
        <td><button class="text-button" data-action="open-invoice" data-id="${esc(sale.id)}">View / print</button></td>
      </tr>
    `).join("");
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
    if (!state.modal || state.modal.type !== "product") return "";

    const product = state.modal.product;
    return `
      <div class="modal-backdrop">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
          <div class="modal-heading">
            <div><h2 id="product-modal-title">${product ? "Edit part" : "Add a part"}</h2>
              <p class="muted">Enter the part details and stock quantity.</p></div>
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
                <input name="low_stock_threshold" type="number" min="0" step="1" required value="${esc(product?.low_stock_threshold ?? 5)}">
              </label>
            </div>
            <div class="modal-actions">
              <button class="button button-light" type="button" data-action="close-modal">Cancel</button>
              <button class="button button-primary" type="submit">${product ? "Save changes" : "Add part"}</button>
            </div>
          </form>
        </section>
      </div>`;
  }

  function renderInvoice() {
    const sale = state.invoice.sale;
    const items = state.invoice.items || [];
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
            <div><span>Payment</span><strong>${esc(paymentName(sale.payment_method))}</strong></div>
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
            <div><span>Amount tendered</span><strong>${money(sale.amount_tendered)}</strong></div>
            <div><span>Change</span><strong>${money(sale.change_due)}</strong></div>
          </section>

          <footer class="invoice-footer">
            <strong>Thank you for your business.</strong>
            <p>Prices are in LKR. No tax or VAT applied.</p>
          </footer>
        </article>
      </main>`;
  }

  async function refreshData({ renderAfter = true } = {}) {
    if (!state.session) return;

    state.loading = true;
    if (renderAfter) render();

    try {
      const [productsResult, salesResult, settingsResult] = await Promise.all([
        supabase.from("products").select("*").order("name"),
        supabase.from("sales").select("*").order("created_at", { ascending: false }).limit(500),
        supabase.from("shop_settings").select("*").eq("id", 1).maybeSingle()
      ]);

      const error = productsResult.error || salesResult.error || settingsResult.error;
      if (error) throw error;

      state.products = productsResult.data || [];
      state.sales = salesResult.data || [];
      state.settings = settingsResult.data || {
        shop_name: "Spare Parts Shop",
        address: "",
        phone: ""
      };
      state.loading = false;
      if (renderAfter) render();
    } catch (error) {
      state.loading = false;
      if (renderAfter) render();
      throw error;
    }
  }

  async function fetchInvoice(id) {
    const [saleResult, itemsResult] = await Promise.all([
      supabase.from("sales").select("*").eq("id", id).single(),
      supabase.from("sale_items").select("*").eq("sale_id", id)
    ]);

    if (saleResult.error) throw saleResult.error;
    if (itemsResult.error) throw itemsResult.error;

    return { sale: saleResult.data, items: itemsResult.data || [] };
  }

  function updateCart(id, change) {
    const product = state.products.find(item => item.id === id);
    if (!product) return;

    const existing = state.cart.find(item => item.product_id === id);
    const quantity = existing?.quantity || 0;
    const nextQuantity = quantity + change;

    if (nextQuantity > Number(product.stock)) {
      showToast("There is not enough stock for that quantity.", "error");
      return;
    }

    if (nextQuantity <= 0) {
      state.cart = state.cart.filter(item => item.product_id !== id);
    } else if (existing) {
      existing.quantity = nextQuantity;
    } else {
      state.cart.push({ product_id: id, quantity: nextQuantity });
    }

    state.tendered = cartTotal().toFixed(2);
    render();
  }

  async function saveProduct(form) {
    const data = new FormData(form);
    const name = String(data.get("name") || "").trim();
    const partNumber = String(data.get("part_number") || "").trim();
    const cost = Number(data.get("cost"));
    const price = Number(data.get("price"));
    const stock = Number(data.get("stock"));
    const threshold = Number(data.get("low_stock_threshold"));

    if (!name) throw new Error("Enter a part name.");
    if (![cost, price, stock, threshold].every(Number.isFinite)) {
      throw new Error("Check the numbers entered for this part.");
    }
    if (cost < 0 || price < 0 || stock < 0 || threshold < 0) {
      throw new Error("Values cannot be negative.");
    }

    const payload = {
      name,
      part_number: partNumber || null,
      brand: String(data.get("brand") || "").trim(),
      fitment: String(data.get("fitment") || "").trim(),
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

  async function saveSettings(form) {
    const data = new FormData(form);
    const payload = {
      id: 1,
      shop_name: String(data.get("shop_name") || "").trim(),
      address: String(data.get("address") || "").trim(),
      phone: String(data.get("phone") || "").trim(),
      updated_at: new Date().toISOString()
    };

    if (!payload.shop_name) throw new Error("Enter your shop name.");

    const { error } = await supabase
      .from("shop_settings")
      .upsert(payload, { onConflict: "id" });

    if (error) throw error;

    await refreshData();
    showToast("Shop details saved.");
  }

  async function completeSale(paymentMethod) {
    if (!state.cart.length) throw new Error("The cart is empty.");

    const total = cartTotal();
    const tendered = paymentMethod === "cash" ? Number(state.tendered) : total;

    if (paymentMethod === "cash" && (!Number.isFinite(tendered) || tendered < total)) {
      throw new Error("Amount tendered must cover the sale total.");
    }

    const items = state.cart.map(item => ({
      product_id: item.product_id,
      quantity: item.quantity
    }));

    const { data, error } = await supabase.rpc("complete_sale", {
      p_items: items,
      p_amount_tendered: tendered,
      p_payment_method: paymentMethod
    });

    if (error) throw error;

    const saleId = typeof data === "string"
      ? data
      : Array.isArray(data)
        ? data[0]
        : data?.complete_sale || data?.id;

    if (!saleId) throw new Error("The sale was saved, but its invoice ID was not returned.");

    state.cart = [];
    state.tendered = "";
    state.returnView = "pos";

    // The sale has already been recorded. Refreshing the stock is best-effort.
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
      showToast("Sale completed. Open it from Sales to print the invoice.", "error");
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

    switch (button.dataset.action) {
      case "logout": {
        const { error } = await supabase.auth.signOut();
        if (error) showToast(error.message, "error");
        break;
      }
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
      case "close-modal":
        state.modal = null;
        render();
        break;
      case "delete-product": {
        const product = state.products.find(item => item.id === id);
        if (!product || !confirm(`Delete "${product.name}" from inventory?`)) break;
        const { error } = await supabase.from("products").delete().eq("id", id);
        if (error) {
          showToast(error.message, "error");
        } else {
          await refreshData();
          showToast("Part deleted.");
        }
        break;
      }
      case "add-to-cart":
        updateCart(id, 1);
        break;
      case "cart-plus":
        updateCart(id, 1);
        break;
      case "cart-minus":
        updateCart(id, -1);
        break;
      case "cart-remove":
        state.cart = state.cart.filter(item => item.product_id !== id);
        state.tendered = cartTotal().toFixed(2);
        render();
        break;
      case "clear-cart":
        if (confirm("Clear the current sale?")) {
          state.cart = [];
          state.tendered = "";
          render();
        }
        break;
      case "open-invoice":
        try {
          state.returnView = state.view;
          state.invoice = await fetchInvoice(id);
          render();
        } catch (error) {
          showToast(error.message, "error");
        }
        break;
      case "close-invoice":
        state.invoice = null;
        state.view = state.returnView;
        render();
        break;
      case "print-invoice":
        window.print();
        break;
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
      const rows = document.getElementById("sales-rows");
      if (rows) rows.innerHTML = salesRows();
    } else if (target.id === "amount-tendered") {
      state.tendered = target.value;
      updateChangePreview();
    }
  }

  function handleChange(event) {
    if (event.target.name !== "payment_method") return;

    state.paymentMethod = event.target.value;
    const input = document.getElementById("amount-tendered");

    if (state.paymentMethod !== "cash") {
      state.tendered = cartTotal().toFixed(2);
      if (input) {
        input.value = state.tendered;
        input.disabled = true;
      }
    } else if (input) {
      input.disabled = false;
    }

    updateChangePreview();
  }

  function updateChangePreview() {
    const node = document.getElementById("change-preview");
    if (!node) return;

    const total = cartTotal();
    const tendered = Number(state.tendered || 0);
    const short = tendered < total;

    node.textContent = short
      ? `Short by ${money(total - tendered)}`
      : `Change due: ${money(tendered - total)}`;
    node.classList.toggle("negative", short);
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
          const data = new FormData(form);
          const { error } = await supabase.auth.signInWithPassword({
            email: String(data.get("email") || "").trim(),
            password: String(data.get("password") || "")
          });
          if (error) throw error;
          break;
        }
        case "product":
          await saveProduct(form);
          break;
        case "settings":
          await saveSettings(form);
          break;
        case "checkout": {
          const data = new FormData(form);
          await completeSale(String(data.get("payment_method") || "cash"));
          break;
        }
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
    const { data, error } = await supabase.auth.getSession();

    if (error) {
      render();
      showToast(error.message, "error");
      return;
    }

    state.session = data.session;
    render();

    supabase.auth.onAuthStateChange((event, session) => {
      state.session = session;

      if (event === "SIGNED_OUT" || !session) {
        state.products = [];
        state.sales = [];
        state.cart = [];
        state.invoice = null;
        state.loading = false;
        render();
      } else if (event === "SIGNED_IN") {
        state.loading = true;
        render();
        setTimeout(async () => {
          try {
            await refreshData();
          } catch (loadError) {
            showToast(loadError.message, "error");
          }
        }, 0);
      }
    });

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