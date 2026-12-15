const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const state = {
  data: null,
  cart: [],
  manualCharges: [],
  manualChargeEditorId: null,
  saleDiscountPercent: 0,
  orders: [],
  expenses: [],
  shift: { open: false, openingCash: 0, openedAt: null, lastClosedAt: null },
  nextTicketValue: "--",
  currentView: "cashier",
  activeCategory: null,
  activeFolder: null,
  activeSubcategory: null,
  selectedProduct: null,
  selectedOrder: null,
  editOrder: null,
  pendingEditOrderId: null,
  receiptOrder: null,
  settingsEditor: { type: null, id: null, categoryId: null },
  totalTickets: 0,
  usingApi: true,
  dbConnected: false,
  readyNotificationPanelOpen: false,
  refreshingOrders: false
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const nowIso = () => new Date().toISOString();
const chileDateKey = (value = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(value));
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
};
const businessDayKey = (value = new Date()) => {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  let key = `${map.year}-${map.month}-${map.day}`;
  if (Number(map.hour) < 5) {
    const previous = new Date(`${key}T12:00:00Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    key = previous.toISOString().slice(0, 10);
  }
  return key;
};
const fmtMoney = (value) => money.format(Number(value || 0));
const uid = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
const slug = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const DEFAULT_MEATS = ["Mechada", "Ave", "Churrasco"];
const MAYO_OPTIONS = ["Sin Mayo", "Mayo Casera", "Mayo Fabrica"];
const READY_ORDER_STATUS = "Listo para entrega";
const CATALOG_GROUPS = [
  { id: "completos", name: "Completos", match: (cat) => cat.name.startsWith("Completos") },
  { id: "papas", name: "Papas Fritas", match: (cat) => /papa|papas|salchipapas|pincho/i.test(cat.name) },
  { id: "pichangas", name: "Pichangas", match: (cat) => /pichanga|chorrillana/i.test(cat.name) },
  { id: "sandwich", name: "Sandwich", match: (cat) => /sandwich/i.test(cat.name) },
  { id: "promociones", name: "Promociones", match: (cat) => /promociones/i.test(cat.name) },
  { id: "otros", name: "Otros", match: () => true }
];
const elapsed = (iso) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  const mins = Math.floor(seconds / 60);
  const hrs = Math.floor(mins / 60);
  if (hrs) return `${hrs}h ${mins % 60}m`;
  if (mins) return `${mins}m`;
  return `${seconds}s`;
};
const scheduledTimeFor = (order) => order?.scheduledTime || order?.delivery?.scheduledTime || "";
const fulfillmentTypeFor = (order) => order?.fulfillmentType || order?.delivery?.fulfillmentType || "";
const isReadyForDelivery = (order) => order?.status === READY_ORDER_STATUS;
const documentStatus = (order) => {
  if (order?.status === "Entregado") return { label: "Entregado", tone: "delivered", detail: "Pedido finalizado" };
  if (isReadyForDelivery(order)) return { label: "Avisado a caja", tone: "ready", detail: "Pedido listo para entregar" };
  return { label: "En preparación", tone: "preparing", detail: `${elapsed(order?.createdAt)} en preparación` };
};
const readyNotificationKey = (order) => `${order.id}:${order.statusChangedAt || "ready"}`;

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
};

function getMeatOptions() {
  const configured = (state.data?.meats || []).map((item) => item.name?.trim()).filter(Boolean);
  return configured.length ? configured : DEFAULT_MEATS;
}

function initializeUiPreferences() {
  const savedSidebar = store.get("sidebar-collapsed", null);
  const collapsed = savedSidebar === null ? window.matchMedia("(max-width: 1100px)").matches : !!savedSidebar;
  document.querySelector(".app-shell")?.classList.toggle("sidebar-collapsed", collapsed);
  updateSidebarToggle(collapsed);
  applyTheme(store.get("theme-mode", "system"));
  applyKitchenFontScale(store.get("kitchen-font-scale", 1));
  window.matchMedia("(prefers-color-scheme: light)").addEventListener?.("change", () => {
    if (store.get("theme-mode", "system") === "system") applyTheme("system");
  });
}

function applyKitchenFontScale(value) {
  const scale = Math.min(1.6, Math.max(.8, Number(value || 1)));
  document.documentElement.style.setProperty("--kitchen-font-scale", String(scale));
  const label = $("#kitchenFontLabel");
  if (label) label.textContent = `${Math.round(scale * 100)}%`;
  return scale;
}

function changeKitchenFontScale(delta) {
  const current = Number(getComputedStyle(document.documentElement).getPropertyValue("--kitchen-font-scale")) || 1;
  const next = applyKitchenFontScale(Math.round((current + delta) * 10) / 10);
  store.set("kitchen-font-scale", next);
}

function toggleSidebar() {
  const shell = document.querySelector(".app-shell");
  const collapsed = !shell.classList.contains("sidebar-collapsed");
  shell.classList.toggle("sidebar-collapsed", collapsed);
  store.set("sidebar-collapsed", collapsed);
  updateSidebarToggle(collapsed);
}

function updateSidebarToggle(collapsed) {
  const button = $("#sidebarToggle");
  if (!button) return;
  button.setAttribute("aria-expanded", String(!collapsed));
  button.setAttribute("aria-label", collapsed ? "Mostrar barra lateral" : "Ocultar barra lateral");
}

function applyTheme(mode) {
  const resolved = mode === "system"
    ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
    : mode;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeMode = mode;
  const select = $("#themeMode");
  if (select) select.value = mode;
}

function setThemeMode(mode) {
  if (!["system", "dark", "light"].includes(mode)) mode = "system";
  store.set("theme-mode", mode);
  applyTheme(mode);
}

async function api(path, options = {}) {
  const baseUrl = getConnectionSettings().apiBaseUrl.replace(/\/$/, "");
  const apiRoot = baseUrl.endsWith("/api") ? baseUrl : `${baseUrl}/api`;
  const url = baseUrl ? `${apiRoot}/${path}` : `api/${path}`;
  try {
    const response = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = payload?.error || payload?.message || `Error HTTP ${response.status}`;
      throw new Error(message);
    }
    return payload;
  } catch (error) {
    setDbConnected(false, error.message);
    throw error;
  }
}

async function apiOrLocal(path, options, fallback) {
  try {
    return await api(path, options);
  } catch (error) {
    setDbConnected(false, error.message);
    throw error;
  }
}

async function boot() {
  initializeUiPreferences();
  bindEvents();
  try {
    await loadServerState();
    renderAll();
  } catch (error) {
    renderConnectionBlocked(error);
  }
  setInterval(tick, 1000);
  setInterval(refreshOrdersFromDatabase, 5000);
}

async function loadServerState() {
  await checkDbStatus();
  state.data = await api("settings.php");
  migrateCatalogRules(state.data);
  state.orders = await loadOrders();
  state.shift = await loadShift();
  state.expenses = await loadDailyExpenses();
  await refreshNextTicket();
  await refreshTotalTickets();
}

async function checkDbStatus() {
  const result = await api("status.php");
  setDbConnected(!!result.connected);
}

function emptyData() {
  return {
    categories: [],
    addOns: [],
    meats: DEFAULT_MEATS.map((name) => ({ id: slug(name), name })),
    settings: { dailyDeductions: [], addedIngredientPrice: 1000, savingPercentAfterDeductions: 0, categoryGroups: {}, mainCategories: [], subcategoryFolders: [], categoryOrder: {} }
  };
}

function renderConnectionBlocked(error) {
  state.data = emptyData();
  state.orders = [];
  state.expenses = [];
  state.shift = { open: false, openingCash: 0, openedAt: null, lastClosedAt: null };
  state.nextTicketValue = "--";
  setDbConnected(false, error?.message || "Sin conexion a la base de datos");
  renderAll();
  $("#productGrid").innerHTML = `<div class="empty">No hay conexion con MySQL. Revisa Ajustes > Conexion base de datos y XAMPP.</div>`;
}

function migrateCatalogRules(base) {
  state.data.settings ??= {};
  state.data.settings.categoryGroups ??= {};
  state.data.settings.mainCategories ??= CATALOG_GROUPS.map(({ id, name }) => ({ id, name }));
  let promotionCategory = state.data.categories.find((category) => category.id === "promociones" || /promociones/i.test(category.name));
  if (!promotionCategory) {
    promotionCategory = {
      id: "promociones",
      name: "Promociones",
      description: "Combos con varios productos",
      items: []
    };
    state.data.categories.push(promotionCategory);
  }
  if (!state.data.settings.mainCategories.some((group) => group.id === "promociones")) {
    const otherIndex = state.data.settings.mainCategories.findIndex((group) => group.id === "otros");
    state.data.settings.mainCategories.splice(otherIndex >= 0 ? otherIndex : state.data.settings.mainCategories.length, 0, { id: "promociones", name: "Promociones" });
  }
  state.data.settings.categoryGroups[promotionCategory.id] = "promociones";
  initializeCategoryOrganization();
  state.data.meats = Array.isArray(state.data.meats) && state.data.meats.length
    ? state.data.meats
    : DEFAULT_MEATS.map((name) => ({ id: slug(name), name }));
  const baseById = new Map(base.categories.flatMap((cat) => cat.items.map((item) => [item.id, item])));
  state.data.categories.forEach((cat) => cat.items.forEach((item) => {
    const source = baseById.get(item.id);
    if (!source) return;
    if (source.components && !item.components) item.components = source.components;
    if (source.freeBaseAddOnCount && !item.freeBaseAddOnCount) item.freeBaseAddOnCount = source.freeBaseAddOnCount;
    if (source.requiresMeatChoice) item.requiresMeatChoice = true;
  }));
  const sandwich = state.data.categories.find((cat) => cat.id === "sandwich" || cat.name === "Sandwich");
  sandwich?.items.forEach((item) => { item.requiresMeatChoice = true; });
}

function initializeCategoryOrganization() {
  const settings = state.data.settings;
  settings.subcategoryFolders = Array.isArray(settings.subcategoryFolders) ? settings.subcategoryFolders : [];
  settings.categoryOrder = settings.categoryOrder && typeof settings.categoryOrder === "object" ? settings.categoryOrder : {};
  if (Number(settings.catalogOrganizationVersion || 0) >= 1) return;

  const categoryIds = new Set((state.data.categories || []).map((category) => category.id));
  const defaults = [
    { id: "completos-carne-vacuno", name: "Completos Carne Vacuno", parentId: "completos", categoryIds: ["completos-mechados", "completos-churrasco-vacuno"] },
    { id: "completos-carne-ave", name: "Completos Carne Ave", parentId: "completos", categoryIds: ["completos-ave", "completos-ave-mechado"] },
    { id: "completos-carne-lomo", name: "Completos Carne Lomo", parentId: "completos", categoryIds: ["completos-churrasco-lomo"] }
  ].map((folder) => ({ ...folder, categoryIds: folder.categoryIds.filter((id) => categoryIds.has(id)) }))
    .filter((folder) => folder.categoryIds.length);

  settings.subcategoryFolders.push(...defaults.filter((folder) => !settings.subcategoryFolders.some((saved) => saved.id === folder.id)));
  settings.categoryOrder.completos = [
    ...(categoryIds.has("completos-vienesas") ? ["category:completos-vienesas"] : []),
    ...defaults.map((folder) => `folder:${folder.id}`)
  ];
  settings.catalogOrganizationVersion = 1;
}

function bindEvents() {
  $("#sidebarToggle").addEventListener("click", toggleSidebar);
  $("#floatingCartBtn").addEventListener("click", () => openAppDialog($("#cartDialog")));
  $$(".nav-btn").forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
  $("#productSearch").addEventListener("input", renderProducts);
  $("#clearCartBtn").addEventListener("click", () => confirmAction("Borrar carrito", "Esta accion eliminara todos los productos del carrito.", () => {
    state.cart = [];
    state.manualCharges = [];
    state.saleDiscountPercent = 0;
    renderCart();
  }));
  $("#addSaleDiscountBtn").addEventListener("click", addSaleDiscount);
  $("#applySaleDiscountBtn").addEventListener("click", (event) => { event.preventDefault(); applySaleDiscount(); });
  $("#addManualChargeBtn").addEventListener("click", () => openManualChargeDialog());
  $("#saveManualChargeBtn").addEventListener("click", (event) => { event.preventDefault(); saveManualCharge(); });
  $("#payBtn").addEventListener("click", openPayment);
  $("#confirmPaymentBtn").addEventListener("click", (event) => { event.preventDefault(); confirmPayment(); });
  $("#orderSource").addEventListener("change", renderOrderMetaFields);
  $("#phoneToggle").addEventListener("change", renderOrderMetaFields);
  $("#scheduledOrderToggle").addEventListener("change", renderOrderMetaFields);
  $("#deliveryToggle").addEventListener("change", renderOrderMetaFields);
  $("#deliveryFee").addEventListener("input", renderCart);
  $("#saveOrderChangesBtn").addEventListener("click", (event) => { event.preventDefault(); saveEditedOrder(); });
  $("#cancelOrderEditBtn").addEventListener("click", (event) => { event.preventDefault(); cancelOrderEdit(); });
  $("#deleteEditedOrderBtn").addEventListener("click", (event) => { event.preventDefault(); deleteEditedOrder(); });
  $("#customQty").addEventListener("input", renderUnitCustomizations);
  $("#applyHouseMayoBtn").addEventListener("click", applyHouseMayoToAll);
  $("#addCustomToCartBtn").addEventListener("click", (event) => { event.preventDefault(); addSelectedProductToCart(); });
  $("#refreshOrdersBtn").addEventListener("click", refreshOrdersFromDatabase);
  $("#readyNotificationBtn").addEventListener("click", () => toggleReadyNotifications());
  $("#closeReadyNotificationsBtn").addEventListener("click", () => toggleReadyNotifications(false));
  $("#kitchenFontDecrease").addEventListener("click", () => changeKitchenFontScale(-.1));
  $("#kitchenFontIncrease").addEventListener("click", () => changeKitchenFontScale(.1));
  $("#deleteOrderBtn").addEventListener("click", (event) => { event.preventDefault(); deleteSelectedOrder(); });
  $("#notifyReadyBtn").addEventListener("click", (event) => { event.preventDefault(); confirmReadyOrder(state.selectedOrder?.id); });
  $("#printOrderBtn").addEventListener("click", (event) => { event.preventDefault(); openReceipt(state.selectedOrder); });
  $("#confirmPrintReceiptBtn").addEventListener("click", (event) => { event.preventDefault(); printReceipt(); });
  $("#copyReceiptBtn").addEventListener("click", (event) => { event.preventDefault(); copyReceipt(); });
  $("#confirmEditAuthBtn").addEventListener("click", (event) => { event.preventDefault(); confirmEditAuth(); });
  $("#openShiftBtn").addEventListener("click", () => $("#openShiftDialog").showModal());
  $("#confirmOpenShiftBtn").addEventListener("click", (event) => { event.preventDefault(); openShift(); });
  $("#addDailyExpenseBtn").addEventListener("click", openDailyExpenseDialog);
  $("#confirmDailyExpenseBtn").addEventListener("click", (event) => { event.preventDefault(); addDailyExpense(); });
  $("#closeShiftBtn").addEventListener("click", openCloseShift);
  $("#confirmCloseShiftBtn").addEventListener("click", (event) => { event.preventDefault(); closeShift(); });
  $("#addDeductionBtn").addEventListener("click", () => openDeductionEditor());
  $("#addAddonBtn").addEventListener("click", () => openAddonEditor());
  $("#addMeatBtn").addEventListener("click", () => openMeatEditor());
  $("#addProductBtn").addEventListener("click", () => openProductEditor());
  $("#addMainCategoryBtn").addEventListener("click", () => openMainCategoryEditor());
  $("#addSubcategoryFolderBtn").addEventListener("click", () => openSubcategoryFolderEditor());
  $("#addSubcategoryBtn").addEventListener("click", () => openSubcategoryEditor());
  $("#saveDeductionEditorBtn").addEventListener("click", (event) => { event.preventDefault(); saveDeductionEditor(); });
  $("#saveAddonEditorBtn").addEventListener("click", (event) => { event.preventDefault(); saveAddonEditor(); });
  $("#saveMeatEditorBtn").addEventListener("click", (event) => { event.preventDefault(); saveMeatEditor(); });
  $("#saveProductEditorBtn").addEventListener("click", (event) => { event.preventDefault(); saveProductEditor(); });
  $("#saveMainCategoryBtn").addEventListener("click", (event) => { event.preventDefault(); saveMainCategory(); });
  $("#saveSubcategoryFolderBtn").addEventListener("click", (event) => { event.preventDefault(); saveSubcategoryFolder(); });
  $("#saveSubcategoryBtn").addEventListener("click", (event) => { event.preventDefault(); saveSubcategory(); });
  $("#productEditorCategory").addEventListener("change", renderPromoBuilder);
  $("#promoProductSearch").addEventListener("input", filterPromoProductPicker);
  $("#saveMoveCategoryBtn").addEventListener("click", (event) => { event.preventDefault(); saveMovedCategory(); });
  $("#saveAllSettingsBtn").addEventListener("click", saveAllSettings);
  $("#saveConnectionBtn").addEventListener("click", saveConnectionSettings);
  $("#testConnectionBtn").addEventListener("click", testConnectionSettings);
  $("#themeMode").addEventListener("change", (event) => setThemeMode(event.target.value));
  $("#savingPercentInput").addEventListener("input", (event) => {
    state.data.settings.savingPercentAfterDeductions = Math.min(100, Math.max(0, Number(event.target.value || 0)));
    markSettingsDirty();
  });

  const toggleAddonPrices = () => {
    const show = $("#productEditorAllowsAddons").checked || $("#productEditorAllowsMeatAddon").checked;
    $("#addonPricesFields").classList.toggle("hidden-field", !show);
  };
  $("#productEditorAllowsAddons").addEventListener("change", toggleAddonPrices);
  $("#productEditorAllowsMeatAddon").addEventListener("change", toggleAddonPrices);

  $("#documentFilterDate").addEventListener("change", async () => {
    state.expenses = await loadDailyExpenses();
    renderDocuments();
  });
}

function showView(view) {
  state.currentView = view;
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  $$(".view").forEach((v) => v.classList.remove("active"));
  $(`#${view}View`).classList.add("active");
  $("#viewTitle").textContent = { cashier: "Caja", kitchen: "Cocina", documents: "Documentos", settings: "Ajustes" }[view];
  $("#readyNotificationBtn").classList.toggle("hidden-field", view !== "cashier");
  if (view !== "cashier") toggleReadyNotifications(false);
  if (view === "kitchen") refreshOrdersFromDatabase();
  if (view === "documents") renderDocuments();
  if (view === "documents") refreshOrdersFromDatabase();
  if (view === "settings") renderSettings();
}

function renderAll() {
  $("#todayLabel").textContent = new Date().toLocaleDateString("es-CL", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  state.activeCategory ??= getCatalogGroups()[0]?.id;
  renderShift();
  renderCategories();
  renderProducts();
  renderCart();
  renderKitchen();
  renderReadyNotifications();
  renderDocuments();
  renderSettings();
  renderOrderMetaFields();
  renderEditOrderBar();
}

function tick() {
  renderShift();
  updateKitchenTimers();
  if (state.selectedOrder) updateOrderDetailTimers(state.selectedOrder);
}

function renderCategories() {
  const groups = getCatalogGroups();
  if (!groups.some((group) => group.id === state.activeCategory)) state.activeCategory = groups[0]?.id;
  $("#categoryTabs").innerHTML = groups.map((group) =>
    `<button class="${group.id === state.activeCategory ? "active" : ""}" data-id="${group.id}">
      <span>${group.name}</span>
      <small>${group.categories.reduce((sum, cat) => sum + cat.items.length, 0)} productos</small>
    </button>`
  ).join("");
  $$("#categoryTabs button").forEach((button) => button.addEventListener("click", () => {
    state.activeCategory = button.dataset.id;
    state.activeFolder = null;
    state.activeSubcategory = null;
    $("#productSearch").value = "";
    renderCategories();
    renderProducts();
  }));
}

function renderProducts() {
  const query = $("#productSearch").value.trim().toLowerCase();
  const activeGroup = getCatalogGroups().find((group) => group.id === state.activeCategory) || getCatalogGroups()[0];
  const activeFolder = getSubcategoryFolders(activeGroup?.id).find((folder) => folder.id === state.activeFolder);
  const filteredCategories = query
    ? state.data.categories.map((cat) => ({
      ...cat,
      items: cat.items.filter((item) => searchableProductText(cat, item).includes(query))
    })).filter((cat) => cat.items.length)
    : [];

  if (!query && !state.activeSubcategory && !activeFolder) {
    const entries = getOrderedGroupEntries(activeGroup);
    $("#productGrid").innerHTML = `
      <div class="subcategory-grid">
        ${entries.map((entry) => `
          <button type="button" class="subcategory-card ${entry.type === "folder" ? "folder-card" : ""}" ${entry.type === "folder" ? `data-folder="${entry.id}"` : `data-subcategory="${entry.id}"`}>
            <strong>${entry.name}</strong>
            <span>${entry.description || (entry.type === "folder" ? `${entry.categories.length} ${entry.categories.length === 1 ? "tipo" : "tipos"}` : `${entry.items.length} productos`)}</span>
            <span>${entry.productCount} productos →</span>
          </button>
        `).join("")}
      </div>
    ` || `<div class="empty">No hay subcategorias para mostrar.</div>`;
    $$("#productGrid [data-folder]").forEach((button) => button.addEventListener("click", () => {
      state.activeFolder = button.dataset.folder;
      state.activeSubcategory = null;
      renderProducts();
    }));
    $$("#productGrid [data-subcategory]").forEach((button) => button.addEventListener("click", () => {
      state.activeSubcategory = button.dataset.subcategory;
      renderProducts();
    }));
    return;
  }

  if (!query && !state.activeSubcategory && activeFolder) {
    const categories = getFolderCategories(activeFolder, activeGroup);
    $("#productGrid").innerHTML = `
      <div class="subcategory-toolbar">
        <button type="button" class="ghost small" id="backToMainSubcategories">← Subcategorias</button>
        <strong>${activeFolder.name}</strong>
      </div>
      <div class="subcategory-grid">
        ${categories.map((category) => `
          <button type="button" class="subcategory-card" data-subcategory="${category.id}">
            <strong>${category.name}</strong>
            <span>${category.description || `${category.items.length} productos`}</span>
            <span>${category.items.length} productos →</span>
          </button>
        `).join("")}
      </div>`;
    $("#backToMainSubcategories").addEventListener("click", () => {
      state.activeFolder = null;
      renderProducts();
    });
    $$("#productGrid [data-subcategory]").forEach((button) => button.addEventListener("click", () => {
      state.activeSubcategory = button.dataset.subcategory;
      renderProducts();
    }));
    return;
  }

  const categories = query
    ? filteredCategories
    : (activeGroup?.categories || []).filter((category) => category.id === state.activeSubcategory);

  $("#productGrid").innerHTML = `${query ? "" : `
    <div class="subcategory-toolbar">
      <button type="button" class="ghost small" id="backToSubcategories">← Subcategorias</button>
      <strong>${categories[0]?.name || "Productos"}</strong>
    </div>
  `}${categories.map((category) => `
    <section class="product-group">
      <div class="product-group-title">
        <h3>${category.name}</h3>
        <span>${category.items.length}</span>
      </div>
      <div class="product-group-grid">
        ${category.items.map((item) => `
          <article class="product-card">
            <div>
              <h3>${item.name}</h3>
              <p>${productCardDescription(category, item)}</p>
            </div>
            <div class="product-card-foot">
              <div class="price">${fmtMoney(item.price)}</div>
              <button class="primary small" data-category="${category.id}" data-product="${item.id}">Agregar</button>
            </div>
          </article>
        `).join("")}
      </div>
    </section>
  `).join("") || `<div class="empty">No hay productos para mostrar.</div>`}`;
  $("#backToSubcategories")?.addEventListener("click", () => {
    state.activeSubcategory = null;
    renderProducts();
  });
  $$("#productGrid [data-product]").forEach((button) => button.addEventListener("click", () => {
    const category = state.data.categories.find((cat) => cat.id === button.dataset.category);
    openCustomize(category, category.items.find((i) => i.id === button.dataset.product));
  }));
}

function getSubcategoryFolders(parentId = null) {
  const folders = state.data?.settings?.subcategoryFolders || [];
  return parentId ? folders.filter((folder) => folder.parentId === parentId) : folders;
}

function getFolderForCategory(categoryId) {
  return getSubcategoryFolders().find((folder) => (folder.categoryIds || []).includes(categoryId)) || null;
}

function getFolderCategories(folder, group = null) {
  const allowed = new Set((group?.categories || state.data.categories || []).map((category) => category.id));
  const byId = new Map((state.data.categories || []).map((category) => [category.id, category]));
  return (folder.categoryIds || []).filter((id) => allowed.has(id) && byId.has(id)).map((id) => byId.get(id));
}

function getOrderedGroupEntries(group) {
  if (!group) return [];
  const folders = getSubcategoryFolders(group.id).map((folder) => {
    const categories = getFolderCategories(folder, group);
    return { ...folder, type: "folder", categories, productCount: categories.reduce((sum, category) => sum + category.items.length, 0) };
  });
  const groupedIds = new Set(folders.flatMap((folder) => folder.categoryIds || []));
  const categories = group.categories.filter((category) => !groupedIds.has(category.id)).map((category) => ({
    ...category,
    type: "category",
    productCount: category.items.length
  }));
  const entries = [...categories, ...folders];
  const byKey = new Map(entries.map((entry) => [`${entry.type}:${entry.id}`, entry]));
  const savedOrder = state.data.settings.categoryOrder?.[group.id] || [];
  const ordered = savedOrder.map((key) => byKey.get(key)).filter(Boolean);
  const used = new Set(ordered.map((entry) => `${entry.type}:${entry.id}`));
  return [...ordered, ...entries.filter((entry) => !used.has(`${entry.type}:${entry.id}`))];
}

function searchableProductText(category, item) {
  const componentText = (item.components || []).map((component) => `${component.name} ${(component.baseIngredients || []).join(" ")}`).join(" ");
  return `${item.name} ${category.name} ${(item.baseIngredients || []).join(" ")} ${componentText}`.toLowerCase();
}

function productCardDescription(category, item) {
  if (category.id === "promociones" || /promoc/i.test(category.name)) {
    return promotionDefinitionLines(item).join(" · ") || category.description || "Promocion";
  }
  return item.baseIngredients?.length ? item.baseIngredients.join(" + ") : category.description;
}

function findProductRecord(productId) {
  if (!productId) return null;
  for (const category of state.data?.categories || []) {
    const product = category.items.find((item) => item.id === productId);
    if (product) return { category, product };
  }
  return null;
}

function cleanPromotionComponentName(name = "Producto") {
  return String(name).replace(/\s+\d+$/, "").trim();
}

function promotionComponentLabel(component) {
  const record = findProductRecord(component.productId);
  const productName = component.productName || record?.product.name || cleanPromotionComponentName(component.name);
  const categoryName = component.categoryName || record?.category.name || "";
  if (/^bebida/i.test(categoryName) && !productName.toLowerCase().includes(categoryName.toLowerCase())) return `${categoryName} ${productName}`;
  if (/completos? vienesas?/i.test(categoryName) && !/vienesa/i.test(productName)) return `${productName} Vienesa`;
  if (/^papas? fritas?$/i.test(categoryName) && !/papa/i.test(productName)) return `Papa ${productName}`;
  if (/^(individual|\d+\s*personas?)$/i.test(productName) && categoryName) return `${categoryName} - ${productName}`;
  return productName;
}

function promotionDefinitionLines(item) {
  const grouped = new Map();
  (item.components || []).forEach((component) => {
    const label = promotionComponentLabel(component);
    grouped.set(label, (grouped.get(label) || 0) + Number(component.quantity || 1));
  });
  return [...grouped.entries()].map(([label, quantity]) => `${quantity} x ${label}`);
}

function getCatalogGroups() {
  const categories = state.data?.categories || [];
  const overrides = state.data?.settings?.categoryGroups || {};
  const definitions = getMainCategoryDefinitions();
  const groupFor = (cat) => overrides[cat.id] || CATALOG_GROUPS.find((group) => group.match(cat))?.id || "otros";
  const used = new Set();
  const make = (group) => {
    const matches = categories.filter((cat) => !used.has(cat.id) && groupFor(cat) === group.id);
    matches.forEach((cat) => used.add(cat.id));
    return matches.length ? { id: group.id, name: group.name, categories: matches } : null;
  };
  return definitions.map(make).filter(Boolean);
}

function getMainCategoryDefinitions() {
  const saved = state.data?.settings?.mainCategories;
  return Array.isArray(saved) && saved.length
    ? saved
    : CATALOG_GROUPS.map(({ id, name }) => ({ id, name }));
}

function openCustomize(category, item, existing = null) {
  state.selectedProduct = { category, item, existing };
  $("#customizeCategory").textContent = category.name;
  $("#customizeTitle").textContent = item.name;
  $("#customQty").value = existing?.quantity || 1;
  $("#customPrice").value = fmtMoney(item.price);
  renderUnitCustomizations();
  $("#customizeDialog").showModal();
}

function renderUnitCustomizations() {
  const { item, existing } = state.selectedProduct || {};
  if (!item) return;
  const quantity = Math.max(1, Number($("#customQty").value || 1));
  const existingUnits = existing?.units || [];

  const components = getItemComponents(item);
  const allowsMayo = components.some(c => c.requiresMayoChoice);
  const commonPrice = (item.customAddonPrice !== undefined && item.customAddonPrice !== null && item.customAddonPrice > 0)
    ? item.customAddonPrice
    : (state.data.addOns[0]?.price || 1000);
  const meatPrice = (item.customMeatPrice !== undefined && item.customMeatPrice !== null && item.customMeatPrice > 0)
    ? item.customMeatPrice
    : 1500;

  let desc = allowsMayo ? "La mayo es elegible. " : "No incluye mayo. ";
  if (components.some(c => c.allowsAddons)) {
    desc += `Agregados comunes suman ${fmtMoney(commonPrice)} c/u. `;
  }
  if (components.some(c => c.allowsMeatAddon)) {
    desc += `Carne extra suma ${fmtMoney(meatPrice)}. `;
  }

  const unitBlocks = Array.from({ length: quantity }, (_, index) => {
    const unit = normalizeUnit(existingUnits[index], item);
    return `
      <section class="unit-card compact-unit" data-unit="${index}">
        <h3>Producto ${index + 1}</h3>
        ${unit.components.map((component, componentIndex) => renderComponentCustomization(component, index, componentIndex)).join("")}
      </section>
    `;
  }).join("");
  $("#unitCustomizations").innerHTML = unitBlocks;
  bindAddonCycleButtons();
}

function getItemComponents(item) {
  return (item.components?.length ? item.components : [{
    name: item.name,
    baseIngredients: item.baseIngredients || [],
    requiresMeatChoice: !!item.requiresMeatChoice,
    freeBaseAddOnCount: Number(item.freeBaseAddOnCount || 0),
    requiresMayoChoice: !!item.requiresMayoChoice,
    allowsAddons: item.allowsAddons !== false,
    allowsMeatAddon: !!item.allowsMeatAddon,
    customAddonPrice: item.customAddonPrice,
    customMeatPrice: item.customMeatPrice
  }]).map((component, index) => ({
    id: component.id || `${slug(component.name || item.name)}-${index}`,
    productId: component.productId || "",
    productName: component.productName || "",
    categoryName: component.categoryName || "",
    name: component.name || item.name,
    baseIngredients: component.baseIngredients || [],
    requiresMeatChoice: !!component.requiresMeatChoice || (component.baseIngredients || []).some(ing => ing.trim() === 'Carne'),
    freeBaseAddOnCount: Number(component.freeBaseAddOnCount || 0),
    requiresMayoChoice: component.requiresMayoChoice !== undefined ? !!component.requiresMayoChoice : (component.baseIngredients || []).includes("Mayonesa"),
    allowsAddons: component.allowsAddons !== undefined ? !!component.allowsAddons : true,
    allowsMeatAddon: !!component.allowsMeatAddon,
    customAddonPrice: component.customAddonPrice,
    customMeatPrice: component.customMeatPrice
  }));
}

function normalizeUnit(unit, item) {
  if (unit?.components?.length) {
    const baseComponents = getItemComponents(item);
    return {
      components: baseComponents.map((base, index) => ({
        ...base,
        ...(unit.components[index] || {}),
        baseIngredients: base.baseIngredients,
        requiresMeatChoice: base.requiresMeatChoice,
        freeBaseAddOnCount: base.freeBaseAddOnCount,
        requiresMayoChoice: base.requiresMayoChoice,
        allowsAddons: base.allowsAddons,
        allowsMeatAddon: base.allowsMeatAddon,
        customAddonPrice: base.customAddonPrice,
        customMeatPrice: base.customMeatPrice,
        baseAddOns: unit.components[index]?.baseAddOns || [],
        extraAddOns: normalizeExtraAddOns(unit.components[index]?.extraAddOns || unit.components[index]?.added || []),
        removed: unit.components[index]?.removed || [],
        mayoChoice: unit.components[index]?.mayoChoice || "",
        meatChoice: unit.components[index]?.meatChoice || "",
        extraMeatChoice: unit.components[index]?.extraMeatChoice || ""
      }))
    };
  }

  const legacyMeats = unit?.meatChoices || [];
  return {
    components: getItemComponents(item).map((component, index) => ({
      ...component,
      mayoChoice: unit?.mayoChoice || "",
      meatChoice: legacyMeats[index] || legacyMeats[0] || "",
      baseAddOns: unit?.baseAddOns || [],
      extraAddOns: normalizeExtraAddOns(unit?.extraAddOns || unit?.added || []),
      removed: unit?.removed || [],
      extraMeatChoice: unit?.extraMeatChoice || ""
    }))
  };
}

function normalizeExtraAddOns(addOns) {
  if (!Array.isArray(addOns)) return [];
  return addOns.map((item) => typeof item === "string" ? { name: item, quantity: 1 } : { name: item.name, quantity: Number(item.quantity || 1) }).filter((item) => item.name && item.quantity > 0);
}

function renderComponentCustomization(component, unitIndex, componentIndex) {
  const baseAddOnCount = Number(component.freeBaseAddOnCount || 0);
  const hasSavedChanges = baseAddOnCount > 0 || (component.removed || []).length > 0 ||
    (component.extraAddOns || []).length > 0 || !!component.extraMeatChoice;
  return `
    <section class="component-card compact-component" data-component="${componentIndex}" data-product-id="${component.productId || ""}">
      <h4>${component.name}</h4>
      <div class="component-fields">
        ${component.requiresMayoChoice ? `
          <label class="field">
            <span>Mayo</span>
            <select data-kind="mayo" required>
              <option value="">Seleccionar</option>
              ${MAYO_OPTIONS.map((option) => `<option value="${option}" ${component.mayoChoice === option ? "selected" : ""}>${option}</option>`).join("")}
            </select>
          </label>
        ` : ""}
        ${component.requiresMeatChoice ? `
          <label class="field">
            <span>Carne</span>
            <select data-kind="meat" required>
              <option value="">Seleccionar</option>
              ${getMeatOptions().map((option) => `<option value="${option}" ${component.meatChoice === option ? "selected" : ""}>${option}</option>`).join("")}
            </select>
          </label>
        ` : ""}
      </div>
      <details class="component-options" ${hasSavedChanges ? "open" : ""}>
        <summary>Ingredientes y agregados</summary>
        <div class="component-options-body">
      ${baseAddOnCount ? `
        <div class="base-addon-box">
          <strong>Agregados base sin costo</strong>
          ${Array.from({ length: baseAddOnCount }, (_, index) => `
            <label class="field">
              <span>Agregado base ${index + 1}</span>
              <select data-kind="base-addon" data-base-index="${index}" required>
                <option value="">Seleccionar</option>
                ${state.data.addOns.map((addon) => `<option value="${addon.name}" ${(component.baseAddOns || [])[index] === addon.name ? "selected" : ""}>${addon.name}</option>`).join("")}
              </select>
            </label>
          `).join("")}
        </div>
      ` : ""}
      <div class="chips">
        ${(component.baseIngredients || []).map((ingredient) => `<label class="chip"><input type="checkbox" data-kind="removed" value="${ingredient}" ${(component.removed || []).includes(ingredient) ? "checked" : ""}> Sin ${ingredient}</label>`).join("")}
      </div>
      ${component.allowsAddons ? `
        <div class="addon-cycle-list">
          ${state.data.addOns.map((addon) => {
            const quantity = (component.extraAddOns || []).find((item) => item.name === addon.name)?.quantity || 0;
            return `<button type="button" class="addon-cycle ${quantity ? "active" : ""}" data-kind="extra-addon" data-addon="${addon.name}" data-count="${quantity}">
              + ${addon.name}${quantity === 2 ? " (2)" : ""}
            </button>`;
          }).join("")}
        </div>
      ` : ""}
      ${component.allowsMeatAddon ? `
        <div class="meat-addon-box" style="margin-top: 12px; border-top: 1px dashed var(--line); padding-top: 12px;">
          <label class="switch-field" style="margin-bottom: 8px;">
            <input type="checkbox" data-kind="extra-meat-toggle" ${component.extraMeatChoice ? "checked" : ""}>
            <span>+ Agregar Carne Extra</span>
          </label>
          <div class="extra-meat-choice-wrapper ${component.extraMeatChoice ? "" : "hidden-field"}" style="margin-bottom: 8px;">
            <label class="field">
              <span>Seleccionar carne extra</span>
              <select data-kind="extra-meat-choice">
                <option value="">Seleccionar carne</option>
                ${getMeatOptions().map((option) => `<option value="${option}" ${component.extraMeatChoice === option ? "selected" : ""}>${option}</option>`).join("")}
              </select>
            </label>
          </div>
        </div>
      ` : ""}
        </div>
      </details>
    </section>
  `;
}

function applyHouseMayoToAll() {
  const selects = $$('#unitCustomizations select[data-kind="mayo"]');
  selects.forEach((select) => { select.value = "Mayo Casera"; });
  if (!selects.length) alert("Este producto no necesita seleccionar mayonesa.");
}

function bindAddonCycleButtons() {
  $$("#unitCustomizations [data-kind='extra-addon']").forEach((button) => button.addEventListener("click", () => {
    const next = (Number(button.dataset.count || 0) + 1) % 3;
    button.dataset.count = String(next);
    button.classList.toggle("active", next > 0);
    button.textContent = `+ ${button.dataset.addon}${next === 2 ? " (2)" : ""}`;
  }));

  $$("#unitCustomizations [data-kind='extra-meat-toggle']").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const wrapper = checkbox.closest(".meat-addon-box").querySelector(".extra-meat-choice-wrapper");
      wrapper.classList.toggle("hidden-field", !checkbox.checked);
    });
  });
}

function collectUnits() {
  return $$("#unitCustomizations .unit-card").map((card) => {
    const unitIndex = Number(card.dataset.unit);
    return {
      components: $$(`.unit-card[data-unit="${unitIndex}"] .component-card`).map((componentCard) => {
        const extraMeatToggle = componentCard.querySelector("input[data-kind='extra-meat-toggle']");
        const extraMeatChoice = componentCard.querySelector("select[data-kind='extra-meat-choice']");
        return {
          name: componentCard.querySelector("h4")?.textContent.trim() || "Producto",
          productId: componentCard.dataset.productId || "",
          productName: findProductRecord(componentCard.dataset.productId)?.product.name || cleanPromotionComponentName(componentCard.querySelector("h4")?.textContent.trim()),
          categoryName: findProductRecord(componentCard.dataset.productId)?.category.name || "",
          mayoChoice: componentCard.querySelector('select[data-kind="mayo"]')?.value || "",
          meatChoice: componentCard.querySelector('select[data-kind="meat"]')?.value || "",
          baseAddOns: $$("select[data-kind='base-addon']", componentCard).map((select) => select.value).filter(Boolean),
          removed: $$("input[data-kind='removed']:checked", componentCard).map((input) => input.value),
          extraAddOns: $$("button[data-kind='extra-addon']", componentCard).map((button) => ({
            name: button.dataset.addon,
            quantity: Number(button.dataset.count || 0)
          })).filter((addon) => addon.quantity > 0),
          extraMeatChoice: (extraMeatToggle && extraMeatToggle.checked) ? (extraMeatChoice?.value || "") : ""
        };
      })
    };
  });
}

function addSelectedProductToCart() {
  const { category, item, existing } = state.selectedProduct;
  const quantity = Math.max(1, Number($("#customQty").value || 1));
  const units = collectUnits();
  const requiredComponents = getItemComponents(item);

  if (units.some((unit) => unit.components.some((component, index) => requiredComponents[index]?.requiresMayoChoice && !component.mayoChoice))) {
    alert("Debes seleccionar el tipo de mayo para cada producto.");
    return;
  }
  if (units.some((unit) => unit.components.some((component, index) => requiredComponents[index]?.requiresMeatChoice && !component.meatChoice))) {
    alert("Debes seleccionar el tipo de carne para cada sandwich.");
    return;
  }
  if (units.some((unit) => unit.components.some((component, index) => component.baseAddOns.length !== (requiredComponents[index]?.freeBaseAddOnCount || 0)))) {
    alert("Debes seleccionar los agregados base.");
    return;
  }
  if (units.some((unit, unitIdx) => unit.components.some((component, index) => {
    const req = requiredComponents[index];
    const cardEl = document.querySelector(`.unit-card[data-unit="${unitIdx}"]`);
    const extraMeatToggle = cardEl ? cardEl.querySelector(`.component-card[data-component="${index}"] input[data-kind="extra-meat-toggle"]`) : null;
    return req.allowsMeatAddon && extraMeatToggle && extraMeatToggle.checked && !component.extraMeatChoice;
  }))) {
    alert("Debes seleccionar el tipo de carne extra.");
    return;
  }

  const extra = units.reduce((sum, unit) => sum + unit.components.reduce((unitSum, component, index) => {
    const req = requiredComponents[index];

    // Common extra addons calculation
    const commonAddonsPrice = component.extraAddOns.reduce((addonSum, addon) => {
      const addonDef = state.data.addOns.find(a => a.name === addon.name);
      const singlePrice = (req.customAddonPrice !== undefined && req.customAddonPrice !== null && req.customAddonPrice > 0)
        ? req.customAddonPrice
        : (addonDef ? addonDef.price : 1000);
      return addonSum + addon.quantity * singlePrice;
    }, 0);

    // Extra meat addon calculation
    let meatAddonPrice = 0;
    if (component.extraMeatChoice) {
      meatAddonPrice = (req.customMeatPrice !== undefined && req.customMeatPrice !== null && req.customMeatPrice > 0)
        ? req.customMeatPrice
        : 1500;
    }

    return unitSum + commonAddonsPrice + meatAddonPrice;
  }, 0), 0);

  const cartItem = {
    id: existing?.id || uid(),
    categoryId: category.id,
    categoryName: category.name,
    productId: item.id,
    productName: item.name,
    basePrice: item.price,
    quantity,
    units,
    total: item.price * quantity + extra
  };
  try { window.Availability.assertItems([cartItem]); } catch (error) { alert(error.message); return; }
  if (existing) state.cart = state.cart.map((row) => row.id === existing.id ? cartItem : row);
  else state.cart.push(cartItem);
  $("#customizeDialog").close();
  renderCart();
}

function renderCart() {
  const total = calculateCartTotal();
  const productSubtotal = calculateProductSubtotal();
  state.saleDiscountPercent = normalizeDiscountPercent(state.saleDiscountPercent);
  const discountAmount = calculateSaleDiscount(productSubtotal);
  $("#cartTotal").textContent = fmtMoney(total);
  $("#paymentTotal").textContent = fmtMoney(total);
  $("#cartDiscountLabel").textContent = state.saleDiscountPercent
    ? `${state.saleDiscountPercent}% (-${fmtMoney(discountAmount)})`
    : "0%";
  const productCount = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const lineCount = productCount + state.manualCharges.length;
  $("#cartCount").textContent = lineCount ? `${lineCount} items` : "Sin productos";
  $("#floatingCartCount").textContent = String(lineCount);
  $("#floatingCartTotal").textContent = fmtMoney(total);
  $("#floatingCartBtn").classList.toggle("has-items", lineCount > 0);
  $("#floatingCartBtn").setAttribute("aria-label", `Abrir carrito: ${lineCount} items, ${fmtMoney(total)}`);
  $("#floatingCartBtn").title = `${lineCount} items · ${fmtMoney(total)}`;
  renderManualCharges();
  if (!state.cart.length) {
    $("#cartList").innerHTML = `<div class="empty">${state.manualCharges.length ? "Pedido solo con ventas adicionales." : "Agrega productos para iniciar un pedido."}</div>`;
    return;
  }
  const byCategory = Object.groupBy ? Object.groupBy(state.cart, (item) => item.categoryName) : groupBy(state.cart, (item) => item.categoryName);
  $("#cartList").innerHTML = Object.entries(byCategory).map(([category, items]) => `
    <details class="cart-category" open>
      <summary>${category}<span>${fmtMoney(items.reduce((sum, item) => sum + item.total, 0))}</span></summary>
      <div class="cart-items">
        ${items.map((item) => renderCartItem(item)).join("")}
      </div>
    </details>
  `).join("");
  $$("#cartList [data-edit]").forEach((button) => button.addEventListener("click", () => editCartItem(button.dataset.edit)));
  $$("#cartList [data-remove]").forEach((button) => button.addEventListener("click", () => {
    state.cart = state.cart.filter((item) => item.id !== button.dataset.remove);
    renderCart();
  }));
}

function calculateCartTotal() {
  const productSubtotal = calculateProductSubtotal();
  const discount = calculateSaleDiscount(productSubtotal);
  return roundCashTotal(productSubtotal - discount + getDeliveryMeta().fee);
}

function calculateProductSubtotal() {
  return state.cart.reduce((sum, item) => sum + item.total, 0)
    + state.manualCharges.reduce((sum, item) => sum + Number(item.amount || 0), 0);
}

function roundCashTotal(value) {
  const amount = Math.max(0, Number(value || 0));
  return Math.round(amount / 10) * 10;
}

function normalizeDiscountPercent(value) {
  return Math.max(0, Math.min(100, Number(value || 0)));
}

function formatDiscountPercent(value) {
  const percent = normalizeDiscountPercent(value);
  return Number.isInteger(percent) ? String(percent) : percent.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function orderDiscountPercent(order) {
  if (order.saleDiscountPercent !== undefined && order.saleDiscountPercent !== null) {
    const explicit = normalizeDiscountPercent(order.saleDiscountPercent);
    if (explicit > 0 || Number(order.saleDiscount || 0) <= 0) return explicit;
  }
  const subtotal = Number(order.subtotal || 0);
  return subtotal > 0 ? normalizeDiscountPercent(Number(order.saleDiscount || 0) * 100 / subtotal) : 0;
}

function calculateSaleDiscount(subtotal = calculateProductSubtotal()) {
  return Math.round(Number(subtotal || 0) * normalizeDiscountPercent(state.saleDiscountPercent) / 100);
}

function addSaleDiscount() {
  if (calculateProductSubtotal() <= 0) return alert("Agrega productos o una venta adicional antes de aplicar descuento.");
  $("#saleDiscountHelp").textContent = `El porcentaje se aplica una sola vez al subtotal de ${fmtMoney(calculateProductSubtotal())}.`;
  $("#saleDiscountPercentInput").value = String(Number(state.saleDiscountPercent || 0));
  openAppDialog($("#saleDiscountDialog"));
}

function applySaleDiscount() {
  const percent = Number($("#saleDiscountPercentInput").value || 0);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return alert("Ingresa un porcentaje entre 0 y 100.");
  state.saleDiscountPercent = percent;
  $("#saleDiscountDialog").close();
  renderCart();
}

function openAppDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
    return;
  }
  dialog.setAttribute("open", "");
}

function openManualChargeDialog(id = null) {
  const existing = id ? state.manualCharges.find((item) => item.id === id) : null;
  state.manualChargeEditorId = existing?.id || null;
  $("#manualChargeTitle").textContent = existing ? "Editar cobro adicional" : "Agregar cobro al pedido";
  $("#manualChargeName").value = existing?.name || "";
  $("#manualChargeAmount").value = String(existing?.amount || 0);
  openAppDialog($("#manualChargeDialog"));
}

function saveManualCharge() {
  const name = $("#manualChargeName").value.trim();
  const amount = Number($("#manualChargeAmount").value || 0);
  if (!name) return alert("Ingresa el nombre o detalle de la venta.");
  if (!Number.isFinite(amount) || amount <= 0) return alert("Ingresa un precio valido.");
  const charge = { id: state.manualChargeEditorId || uid(), name, amount: Math.max(0, Math.round(amount)) };
  const index = state.manualCharges.findIndex((item) => item.id === charge.id);
  if (index >= 0) state.manualCharges[index] = charge;
  else state.manualCharges.push(charge);
  state.manualChargeEditorId = null;
  $("#manualChargeDialog").close();
  renderCart();
}

function renderManualCharges() {
  const total = state.manualCharges.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  $("#manualChargesTotal").textContent = fmtMoney(total);
  $("#manualChargesList").innerHTML = state.manualCharges.map((item) => `
    <div class="manual-charge-row">
      <span>${item.name}</span>
      <strong>${fmtMoney(item.amount)}</strong>
      <button type="button" class="ghost small" data-edit-manual-charge="${item.id}">Editar</button>
      <button type="button" class="danger small" data-remove-manual-charge="${item.id}">Quitar</button>
    </div>
  `).join("") || `<small>Sin ventas adicionales.</small>`;
  $$("[data-edit-manual-charge]").forEach((button) => button.addEventListener("click", () => openManualChargeDialog(button.dataset.editManualCharge)));
  $$("[data-remove-manual-charge]").forEach((button) => button.addEventListener("click", () => {
    state.manualCharges = state.manualCharges.filter((item) => item.id !== button.dataset.removeManualCharge);
    renderCart();
  }));
}

function getDeliveryMeta() {
  const enabled = $("#deliveryToggle")?.checked || false;
  const scheduled = $("#scheduledOrderToggle")?.checked || false;
  return {
    enabled,
    address: enabled ? ($("#deliveryAddress").value.trim()) : "",
    fee: enabled ? Number($("#deliveryFee").value || 0) : 0,
    fulfillmentType: $("#fulfillmentType")?.value || "Para llevar",
    scheduledTime: scheduled ? ($("#scheduledOrderTime")?.value || "") : ""
  };
}

function getOrderMeta() {
  const source = $("#orderSource").value;
  const includePhone = source === "Llamada telefonica" || $("#phoneToggle").checked;
  return {
    source,
    callbackPhone: includePhone ? $("#callbackPhone").value.trim() : "",
    delivery: getDeliveryMeta(),
    fulfillmentType: $("#fulfillmentType")?.value || "Para llevar",
    scheduledTime: $("#scheduledOrderToggle")?.checked ? ($("#scheduledOrderTime")?.value || "") : "",
    notes: $("#orderNotes").value.trim()
  };
}

function renderOrderMetaFields() {
  const isCall = $("#orderSource").value === "Llamada telefonica";
  if (isCall) $("#phoneToggle").checked = true;
  $("#phoneToggleField")?.classList.toggle("hidden-field", isCall);
  $("#callbackPhoneField")?.classList.toggle("hidden-field", !isCall && !$("#phoneToggle").checked);
  $("#scheduledOrderFields")?.classList.toggle("hidden-field", !$("#scheduledOrderToggle").checked);
  $("#deliveryFields")?.classList.toggle("hidden-field", !$("#deliveryToggle").checked);
  renderCart();
}

function resetOrderMeta() {
  $("#orderSource").value = "Presencial";
  $("#fulfillmentType").value = "Para llevar";
  $("#callbackPhone").value = "";
  $("#phoneToggle").checked = false;
  $("#scheduledOrderToggle").checked = false;
  $("#scheduledOrderTime").value = "";
  $("#deliveryToggle").checked = false;
  $("#deliveryAddress").value = "";
  $("#deliveryFee").value = "0";
  $("#orderNotes").value = "";
  renderOrderMetaFields();
}

function groupBy(list, cb) {
  return list.reduce((acc, item) => {
    const key = cb(item);
    acc[key] ??= [];
    acc[key].push(item);
    return acc;
  }, {});
}

function renderCartItem(item) {
  const compact = compactItemLines(item);
  return `
    <article class="cart-item">
      <div class="cart-item-head">
        <strong>${compact.title}</strong>
        <span>${fmtMoney(item.total)}</span>
      </div>
      ${compact.details.map((detail) => `<small>− ${detail}</small>`).join("")}
      <div class="cart-item-actions">
        <button class="ghost small" data-edit="${item.id}">Personalizar</button>
        <button class="danger small" data-remove="${item.id}">Quitar</button>
      </div>
    </article>
  `;
}

function summarizeUnits(units) {
  return units.flatMap((unit, index) => formatUnitDetails(unit, index, { compact: true })).join(" / ");
}

function displayItemName(item) {
  return item.productName;
}

function formatUnitDetails(unit, unitIndex, options = {}) {
  const normalized = unit.components?.length ? unit : { components: [{
    name: `Producto ${unitIndex + 1}`,
    mayoChoice: unit.mayoChoice || "",
    meatChoice: unit.meatChoices?.[0] || "",
    baseAddOns: unit.baseAddOns || [],
    extraAddOns: normalizeExtraAddOns(unit.extraAddOns || unit.added || []),
    removed: unit.removed || [],
    extraMeatChoice: unit.extraMeatChoice || ""
  }] };
  return normalized.components.map((component) => {
    const prefix = options.compact ? `P${unitIndex + 1}` : `Producto ${unitIndex + 1}`;
    const namePrefix = normalized.components.length > 1 ? `${prefix} - ${component.name}` : prefix;
    return `${namePrefix}: ${formatComponentDetails(component).join(", ")}`;
  });
}

function formatComponentDetails(component) {
  const parts = [];
  if (component.mayoChoice) parts.push(component.mayoChoice);
  if (component.meatChoice) parts.push(`Carne ${component.meatChoice}`);
  if (component.extraMeatChoice) parts.push(`+ Carne ${component.extraMeatChoice}`);
  (component.baseAddOns || []).forEach((addon) => parts.push(addon));
  (component.removed || []).forEach((ingredient) => parts.push(`Sin ${ingredient}`));
  const extras = formatExtraAddOns(component.extraAddOns || []);
  if (extras.length) parts.push(extras.join(", "));
  
  const hasBaseAddons = (component.baseAddOns || []).length > 0;
  const hasExtras = extras.length > 0 || !!component.extraMeatChoice;
  if (!hasBaseAddons && !hasExtras) {
    parts.push("Sin agregados");
  } else if (hasBaseAddons && !hasExtras) {
    parts.push("Sin agregados extra");
  }
  return parts.length ? parts : ["Sin agregados"];
}

function formatExtraAddOns(addOns) {
  return normalizeExtraAddOns(addOns).map((addon) => addon.quantity === 2 ? `+ Doble ${addon.name}` : `+ ${addon.name}`);
}

function displayMayo(value) {
  return ({ "Mayo Casera": "Mayo de Casa", "Mayo Fabrica": "Mayo de Fabrica" })[value] || value;
}

function compactComponentDetails(component) {
  const parts = [];
  if (component.meatChoice) parts.push(`Carne ${component.meatChoice}`);
  (component.baseAddOns || []).forEach((addon) => parts.push(addon));
  (component.removed || []).forEach((ingredient) => parts.push(`Sin ${ingredient}`));
  normalizeExtraAddOns(component.extraAddOns || []).forEach((addon) => parts.push(addon.quantity > 1 ? `${addon.quantity} x ${addon.name}` : addon.name));
  if (component.extraMeatChoice) parts.push(`Carne extra ${component.extraMeatChoice}`);
  if (component.mayoChoice) parts.push(displayMayo(component.mayoChoice));
  return parts;
}

function compactUnitDescription(unit, unitIndex = 0) {
  const components = unit.components?.length ? unit.components : [{
    name: `Producto ${unitIndex + 1}`,
    mayoChoice: unit.mayoChoice || "",
    meatChoice: unit.meatChoices?.[0] || "",
    baseAddOns: unit.baseAddOns || [],
    extraAddOns: normalizeExtraAddOns(unit.extraAddOns || unit.added || []),
    removed: unit.removed || []
  }];
  return components.map((component) => {
    const description = compactComponentDetails(component).join(", ") || "Normal";
    return components.length > 1 ? `${component.name}: ${description}` : description;
  }).join(" | ");
}

function summarizeItemVariants(item) {
  const grouped = new Map();
  (item.units || []).forEach((unit, index) => {
    const description = compactUnitDescription(unit, index);
    grouped.set(description, (grouped.get(description) || 0) + 1);
  });
  if (!grouped.size) grouped.set("Normal", Number(item.quantity || 1));
  return [...grouped.entries()].map(([description, count]) => ({ description, count }));
}

function compactItemTitle(item, variants = summarizeItemVariants(item)) {
  const base = `${item.quantity} x ${item.categoryName} - ${displayItemName(item)}`;
  const only = variants.length === 1 ? variants[0] : null;
  return only && only.count === Number(item.quantity || 0) && MAYO_OPTIONS.map(displayMayo).includes(only.description)
    ? `${base} (${only.description})`
    : base;
}

function renderCompactItemHtml(item, includePrice = false) {
  const compact = compactItemLines(item);
  return `
    <div class="kitchen-item-line">
      <strong>${compact.title}</strong>${includePrice ? `<span>${fmtMoney(item.total)}</span>` : ""}
      ${compact.details.map((line) => `<small>− ${line}</small>`).join("")}
    </div>
  `;
}

function compactItemLines(item) {
  if (isPromotionCartItem(item)) return compactPromotionLines(item);
  const variants = summarizeItemVariants(item);
  const title = compactItemTitle(item, variants);
  const inlineMayo = variants.length === 1 && title.includes(`(${variants[0].description})`);
  return {
    title,
    details: inlineMayo ? [] : variants.map((variant) => `${variant.count} x ${variant.description}`)
  };
}

function isPromotionCartItem(item) {
  return item.categoryId === "promociones" || /promoc/i.test(item.categoryName || "");
}

function compactPromotionLines(item) {
  const grouped = new Map();
  (item.units || []).forEach((unit) => (unit.components || []).forEach((component) => {
    const label = promotionComponentLabel(component);
    const customization = compactComponentDetails(component).join(", ");
    const key = `${label}\u0000${customization}`;
    const current = grouped.get(key) || { label, customization, count: 0 };
    current.count += 1;
    grouped.set(key, current);
  }));
  const details = [...grouped.values()].map(({ label, customization, count }) =>
    `${count} x ${label}${customization ? ` (${customization})` : ""}`
  );
  return {
    title: Number(item.quantity || 1) > 1 ? `${item.quantity} x ${item.productName}` : item.productName,
    details: details.length ? details : promotionDefinitionLines(item).map((line) => line.replace(/Normal$/i, "").trim())
  };
}

function renderReceiptItemHtml(item) {
  const compact = compactItemLines(item);
  return `
    <section class="receipt-item">
      <div class="receipt-row">
        <strong>${compact.title}</strong>
        <span>${fmtMoney(item.total)}</span>
      </div>
      ${compact.details.length ? `<ul>${compact.details.map((line) => `<li>${line}</li>`).join("")}</ul>` : ""}
    </section>
  `;
}

function editCartItem(id) {
  const existing = state.cart.find((item) => item.id === id);
  const category = state.data.categories.find((cat) => cat.id === existing.categoryId);
  const item = category.items.find((row) => row.id === existing.productId);
  openCustomize(category, item, existing);
}

function openPayment() {
  if (!getShift().open) return alert("Debes iniciar ventas antes de registrar pedidos.");
  if (!state.cart.length && !state.manualCharges.length) return alert("El carrito esta vacio.");
  if (!$("#customerName").value.trim()) return alert("Ingresa el nombre del cliente.");
  const meta = getOrderMeta();
  if (meta.source === "Llamada telefonica" && !meta.callbackPhone) return alert("Ingresa el numero para llamar de vuelta.");
  if ($("#scheduledOrderToggle").checked && !meta.scheduledTime) return alert("Selecciona la hora para entregar el pedido.");
  if (meta.delivery.enabled && (!meta.delivery.address || meta.delivery.fee <= 0)) return alert("Ingresa direccion y monto del delivery.");
  if ($("#cartDialog").open) $("#cartDialog").close();
  $("#paymentDialog").showModal();
}

async function confirmPayment() {
  const confirmButton = $("#confirmPaymentBtn");
  if (confirmButton.disabled) return;
  const paymentMethod = $("input[name='payment']:checked").value;
  const meta = getOrderMeta();
  const originalLabel = confirmButton.textContent;
  confirmButton.disabled = true;
  confirmButton.textContent = "Registrando...";
  try {
    await window.Availability.assertFresh(state.cart);
    const ticketResult = await api("tickets.php", { method: "POST" });
    const order = {
      id: uid(),
      ticket: ticketResult.ticket,
      customerName: $("#customerName").value.trim(),
      paymentMethod,
      source: meta.source,
      callbackPhone: meta.callbackPhone,
      delivery: meta.delivery,
      fulfillmentType: meta.fulfillmentType,
      scheduledTime: meta.scheduledTime,
      notes: meta.notes,
      items: state.cart,
      manualCharges: state.manualCharges,
      subtotal: calculateProductSubtotal(),
      saleDiscountPercent: normalizeDiscountPercent(state.saleDiscountPercent),
      saleDiscount: calculateSaleDiscount(),
      total: calculateCartTotal(),
      status: "Recibido",
      createdAt: nowIso(),
      statusChangedAt: nowIso(),
      visible: true
    };
    await saveOrder(order);
    state.orders.unshift(order);
    state.cart = [];
    state.manualCharges = [];
    state.saleDiscountPercent = 0;
    $("#customerName").value = "";
    resetOrderMeta();
    $("#paymentDialog").close();
    renderAll();
    openReceipt(order);
    try {
      await refreshNextTicket();
      await refreshTotalTickets();
    } catch (error) {
      console.error("El pedido se guardo, pero no se pudo actualizar el siguiente ticket.", error);
    }
  } catch (error) {
    alert(`No se pudo registrar el pedido.\n\n${error.message}\n\nEl carrito se mantuvo sin cambios para que puedas reintentar.`);
  } finally {
    confirmButton.disabled = false;
    confirmButton.textContent = originalLabel;
  }
}

function nextTicket() {
  return state.nextTicketValue || "--";
}

async function refreshNextTicket() {
  const result = await api("tickets.php");
  state.nextTicketValue = result.ticket || "--";
  $("#nextTicket").textContent = state.nextTicketValue;
}

async function refreshTotalTickets() {
  const result = await api("tickets.php?action=total&from=2026-07-03");
  state.totalTickets = Number(result.total || 0);
  const settingValue = $("#totalTicketsSetting");
  if (settingValue) settingValue.textContent = state.totalTickets.toLocaleString("es-CL");
}

async function loadOrders() {
  return api("orders.php");
}

function playNewOrderSound() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const playBeep = (freq, duration, startTime) => {
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();

      oscillator.type = "sine";
      oscillator.frequency.value = freq;

      gainNode.gain.setValueAtTime(0, startTime);
      gainNode.gain.linearRampToValueAtTime(0.4, startTime + 0.05);
      gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      oscillator.start(startTime);
      oscillator.stop(startTime + duration);
    };

    const now = audioCtx.currentTime;
    // Triple ascending chime: A5, C#6, E6
    playBeep(880, 0.25, now);
    playBeep(1109.73, 0.25, now + 0.12);
    playBeep(1318.51, 0.4, now + 0.24);
  } catch (e) {
    console.error("No se pudo reproducir el sonido: ", e);
  }
}

function playReadyOrderSound() {
  try {
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    [1046.5, 1318.5, 1568].forEach((frequency, index) => {
      const oscillator = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscillator.type = "triangle";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0, now + index * .16);
      gain.gain.linearRampToValueAtTime(.45, now + index * .16 + .025);
      gain.gain.exponentialRampToValueAtTime(.001, now + index * .16 + .32);
      oscillator.connect(gain);
      gain.connect(audioCtx.destination);
      oscillator.start(now + index * .16);
      oscillator.stop(now + index * .16 + .34);
    });
  } catch (error) {
    console.error("No se pudo reproducir la campana de pedido listo.", error);
  }
}

function activeReadyOrders() {
  return state.orders.filter((order) => order.visible !== false && isReadyForDelivery(order));
}

function getSeenReadyNotificationKeys() {
  const saved = store.get("ready-order-notifications-seen", []);
  return new Set(Array.isArray(saved) ? saved : []);
}

function markReadyNotificationsSeen() {
  const seen = getSeenReadyNotificationKeys();
  activeReadyOrders().forEach((order) => seen.add(readyNotificationKey(order)));
  store.set("ready-order-notifications-seen", [...seen].slice(-250));
}

function readyNotificationMessage(order) {
  return `El pedido de ${order.customerName} (N° ${order.ticket}) está listo para entrega - Origen: ${order.source || "Presencial"}`;
}

function toggleReadyNotifications(force = null) {
  const panel = $("#readyNotificationsPanel");
  const opening = force === null ? panel.classList.contains("hidden-field") : !!force;
  state.readyNotificationPanelOpen = opening;
  panel.classList.toggle("hidden-field", !opening);
  $("#readyNotificationBtn").setAttribute("aria-expanded", String(opening));
  if (opening) markReadyNotificationsSeen();
  renderReadyNotifications();
}

function renderReadyNotifications() {
  const ready = activeReadyOrders().sort((a, b) => new Date(b.statusChangedAt) - new Date(a.statusChangedAt));
  const seen = getSeenReadyNotificationKeys();
  const unread = ready.filter((order) => !seen.has(readyNotificationKey(order)));
  const button = $("#readyNotificationBtn");
  button.classList.toggle("has-unread", unread.length > 0);
  button.classList.toggle("hidden-field", state.currentView !== "cashier");
  $("#readyNotificationBadge").textContent = String(unread.length);
  $("#readyNotificationBadge").classList.toggle("empty", unread.length === 0);
  $("#readyNotificationsList").innerHTML = ready.length ? ready.map((order) => `
    <article class="ready-notification-item ${seen.has(readyNotificationKey(order)) ? "" : "unread"}">
      <span class="ready-notification-dot" aria-hidden="true"></span>
      <div>
        <strong>${order.customerName}</strong>
        <p>${readyNotificationMessage(order)}</p>
        <small>Notificado ${elapsed(order.statusChangedAt)}</small>
      </div>
      <button type="button" class="ghost small" data-ready-notification-order="${order.id}">Ver pedido</button>
    </article>
  `).join("") : `<div class="empty compact-empty">No hay pedidos listos pendientes de entrega.</div>`;
  $$("#readyNotificationsList [data-ready-notification-order]").forEach((button) => button.addEventListener("click", () => {
    toggleReadyNotifications(false);
    openOrder(button.dataset.readyNotificationOrder);
  }));
}

async function refreshOrdersFromDatabase() {
  if (!state.dbConnected || state.editOrder || state.refreshingOrders) return;
  state.refreshingOrders = true;
  try {
    const freshOrders = await loadOrders();
    setDbConnected(true);

    const previousStatuses = new Map(state.orders.map((order) => [order.id, order.status]));
    if (state.currentView === "kitchen") {
      const oldIds = new Set(state.orders.map((o) => o.id));
      const hasNew = freshOrders.some((o) => !oldIds.has(o.id) && o.visible !== false);
      if (hasNew && state.orders.length > 0) {
        playNewOrderSound();
      }
    }

    const newlyReady = freshOrders.filter((order) => order.visible !== false
      && isReadyForDelivery(order)
      && previousStatuses.get(order.id) !== READY_ORDER_STATUS);

    state.orders = freshOrders;
    if (state.currentView === "cashier" && newlyReady.length) playReadyOrderSound();
    if (state.currentView === "kitchen") renderKitchen();
    if (state.currentView === "documents") renderDocuments();
    renderReadyNotifications();
  } catch (error) {
    setDbConnected(false, error.message);
  } finally {
    state.refreshingOrders = false;
  }
}

async function saveOrder(order) {
  await api("orders.php", { method: "POST", body: order });
}

async function patchOrder(order, action = "") {
  const body = action === "kitchen.ready" || action === "kitchen.delivered"
    ? { status: order.status, statusChangedAt: order.statusChangedAt, visible: order.visible, notificationAction: action }
    : { ...order, ...(action ? { notificationAction: action } : {}) };
  return await api(`orders.php?id=${encodeURIComponent(order.id)}`, { method: "PATCH", body });
}

async function deleteOrderApi(id) {
  await api(`orders.php?id=${encodeURIComponent(id)}`, { method: "DELETE" });
}

function requestEditOrder(id) {
  state.pendingEditOrderId = id;
  $("#editAuthUser").value = "";
  $("#editAuthPass").value = "";
  [$("#receiptDialog"), $("#orderDialog"), $("#cartDialog")].forEach((dialog) => {
    if (dialog?.open) dialog.close();
  });
  openAppDialog($("#authEditDialog"));
}

function confirmEditAuth() {
  if ($("#editAuthUser").value !== "Fe" || $("#editAuthPass").value !== "0626") {
    alert("Credenciales incorrectas.");
    return;
  }
  const orderId = state.pendingEditOrderId;
  $("#authEditDialog").close();
  requestAnimationFrame(() => startOrderEdit(orderId));
}

function startOrderEdit(id) {
  const order = findOrder(id);
  if (!order) return alert("No encontre el pedido.");
  state.editOrder = JSON.parse(JSON.stringify(order));
  state.cart = JSON.parse(JSON.stringify(order.items || []));
  state.manualCharges = JSON.parse(JSON.stringify(order.manualCharges || []));
  const orderSubtotal = Number(order.subtotal || 0);
  state.saleDiscountPercent = normalizeDiscountPercent(
    order.saleDiscountPercent ?? (orderSubtotal > 0 ? Number(order.saleDiscount || 0) * 100 / orderSubtotal : 0)
  );
  $("#customerName").value = order.customerName || "";
  $("#orderSource").value = order.source || "Presencial";
  $("#fulfillmentType").value = order.fulfillmentType || order.delivery?.fulfillmentType || "Para llevar";
  $("#callbackPhone").value = order.callbackPhone || "";
  $("#phoneToggle").checked = !!order.callbackPhone;
  $("#scheduledOrderTime").value = order.scheduledTime || order.delivery?.scheduledTime || "";
  $("#scheduledOrderToggle").checked = !!$("#scheduledOrderTime").value;
  $("#deliveryToggle").checked = !!order.delivery?.enabled;
  $("#deliveryAddress").value = order.delivery?.address || "";
  $("#deliveryFee").value = String(order.delivery?.fee || 0);
  $("#orderNotes").value = order.notes || "";
  $("#editPaymentMethod").value = order.paymentMethod || "Efectivo";
  renderOrderMetaFields();
  renderCart();
  renderEditOrderBar();
  showView("cashier");
  requestAnimationFrame(() => openAppDialog($("#cartDialog")));
}

function renderEditOrderBar() {
  const editing = !!state.editOrder;
  $("#editOrderBar").classList.toggle("active", editing);
  if (editing) $("#editOrderTitle").textContent = `Editando ${state.editOrder.ticket}`;
  $("#payBtn").style.display = editing ? "none" : "block";
  $("#clearCartBtn").style.display = editing ? "none" : "block";
}

async function saveEditedOrder() {
  if (!state.editOrder) return;
  if (!$("#customerName").value.trim()) return alert("Ingresa el nombre del cliente.");
  if (!state.cart.length && !state.manualCharges.length) return alert("El pedido no puede quedar vacio.");
  const meta = getOrderMeta();
  if (meta.source === "Llamada telefonica" && !meta.callbackPhone) return alert("Ingresa el numero para llamar de vuelta.");
  if ($("#scheduledOrderToggle").checked && !meta.scheduledTime) return alert("Selecciona la hora para entregar el pedido.");
  if (meta.delivery.enabled && (!meta.delivery.address || meta.delivery.fee <= 0)) return alert("Ingresa direccion y monto del delivery.");
  const paymentMethod = $("#editPaymentMethod").value;
  if (!["Efectivo", "Transferencia", "Debito", "Otro"].includes(paymentMethod)) {
    return alert("Selecciona un medio de pago valido.");
  }
  const updated = {
    ...state.editOrder,
    customerName: $("#customerName").value.trim(),
    paymentMethod,
    source: meta.source,
    callbackPhone: meta.callbackPhone,
    delivery: meta.delivery,
    fulfillmentType: meta.fulfillmentType,
    scheduledTime: meta.scheduledTime,
    notes: meta.notes,
    items: state.cart,
    manualCharges: state.manualCharges,
    subtotal: calculateProductSubtotal(),
    saleDiscountPercent: normalizeDiscountPercent(state.saleDiscountPercent),
    saleDiscount: calculateSaleDiscount(),
    total: calculateCartTotal()
  };
  const button = $("#saveOrderChangesBtn");
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Guardando...";
  try {
    await patchOrder(updated, "document.edit");
    state.orders = await loadOrders();
    state.editOrder = null;
    state.cart = [];
    state.manualCharges = [];
    state.saleDiscountPercent = 0;
    $("#customerName").value = "";
    resetOrderMeta();
    if ($("#cartDialog").open) $("#cartDialog").close();
    renderAll();
    showView("documents");
  } catch (error) {
    alert(`No se pudo guardar la modificacion.\n\n${error.message}`);
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

function cancelOrderEdit() {
  state.editOrder = null;
  state.cart = [];
  state.manualCharges = [];
  state.saleDiscountPercent = 0;
  $("#customerName").value = "";
  resetOrderMeta();
  if ($("#cartDialog").open) $("#cartDialog").close();
  renderAll();
  showView("documents");
}

function deleteEditedOrder() {
  if (!state.editOrder) return;
  confirmAction("Eliminar pedido", "El pedido desaparecera de Caja, Cocina, Documentos e informes.", async () => {
    const id = state.editOrder.id;
    await deleteOrderApi(id);
    state.orders = await loadOrders();
    state.editOrder = null;
    state.cart = [];
    state.manualCharges = [];
    state.saleDiscountPercent = 0;
    $("#customerName").value = "";
    resetOrderMeta();
    renderAll();
    showView("documents");
  });
}

function renderKitchenOrderCard(order, notified = false) {
  return `
    <article class="order-card ${notified ? "notified-order-card" : ""}" data-order="${order.id}">
      ${scheduledTimeFor(order) ? `<div class="scheduled-order-banner">PARA LAS ${scheduledTimeFor(order)}</div>` : ""}
      ${notified ? `<div class="ready-order-strip">AVISADO A CAJA</div>` : ""}
      <header>
        <div>
          <strong class="ticket-small">${order.ticket}</strong>
          <small class="customer-big">${order.customerName}</small>
        </div>
        <span class="status-pill" data-created-elapsed="${order.id}">${elapsed(order.createdAt)}</span>
      </header>
      <p class="order-meta-line">${fulfillmentTypeFor(order) || "Entrega sin especificar"} · ${order.source || "Presencial"}${order.callbackPhone ? ` - ${order.callbackPhone}` : ""}${order.delivery?.enabled ? ` - Delivery: ${order.delivery.address}` : ""}</p>
      <p>${new Date(order.createdAt).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}</p>
      ${order.notes ? `<p class="order-note"><strong>Comentario:</strong> ${order.notes}</p>` : ""}
      <div class="kitchen-items">${(order.items || []).map((item) => renderCompactItemHtml(item)).join("")}</div>
      <div class="order-actions">
        ${notified ? `<button class="danger small" data-deliver-order="${order.id}">Borrar entregado</button>` : ""}
        <button class="ghost small" data-open-order="${order.id}">Ver pedido</button>
        <button class="ghost small" data-print-receipt="${order.id}">Boleta</button>
      </div>
    </article>
  `;
}

function bindKitchenOrderActions(root) {
  $$("[data-open-order]", root).forEach((button) => button.addEventListener("click", () => openOrder(button.dataset.openOrder)));
  $$("[data-print-receipt]", root).forEach((button) => button.addEventListener("click", () => openReceipt(findOrder(button.dataset.printReceipt))));
  $$("[data-deliver-order]", root).forEach((button) => button.addEventListener("click", () => confirmDeliveredOrder(button.dataset.deliverOrder)));
}

function renderKitchen(update = true) {
  const visible = state.orders.filter((order) => order.visible !== false);
  const notified = visible.filter(isReadyForDelivery);
  const pending = visible.filter((order) => !isReadyForDelivery(order));
  $("#ordersBoard").innerHTML = pending.length
    ? pending.map((order) => renderKitchenOrderCard(order)).join("")
    : `<div class="empty">No hay pedidos pendientes en Cocina.</div>`;
  $("#notifiedOrdersCount").textContent = String(notified.length);
  $("#notifiedOrdersBoard").innerHTML = notified.length
    ? notified.map((order) => renderKitchenOrderCard(order, true)).join("")
    : `<div class="empty compact-empty">Todavia no hay pedidos notificados.</div>`;
  $("#notifiedOrdersArchive").classList.toggle("has-orders", notified.length > 0);
  if (update) {
    bindKitchenOrderActions($("#ordersBoard"));
    bindKitchenOrderActions($("#notifiedOrdersBoard"));
  }
}

function updateKitchenTimers() {
  state.orders.filter((order) => order.visible !== false).forEach((order) => {
    const created = document.querySelector(`[data-created-elapsed="${order.id}"]`);
    if (created) created.textContent = elapsed(order.createdAt);
  });
}

function openOrder(id) {
  state.selectedOrder = state.orders.find((order) => order.id === id);
  renderOrderDetail(state.selectedOrder);
  $("#orderDialog").showModal();
}

function renderOrderDetail(order) {
  if (!order) return;
  $("#notifyReadyBtn").classList.toggle("hidden-field", isReadyForDelivery(order));
  $("#orderTicketLabel").textContent = `${order.ticket} - ${elapsed(order.createdAt)}`;
  $("#orderCustomerLabel").textContent = order.customerName;
  $("#orderDetail").innerHTML = `
    <p>Registrado a las ${new Date(order.createdAt).toLocaleTimeString("es-CL")} (${elapsed(order.createdAt)} atras)</p>
    ${scheduledTimeFor(order) ? `<div class="scheduled-order-banner">PARA LAS ${scheduledTimeFor(order)}</div>` : ""}
    <p><strong>Entrega:</strong> ${fulfillmentTypeFor(order) || "Sin especificar"}</p>
    <p><strong>Origen:</strong> ${order.source || "Presencial"}${order.callbackPhone ? ` - ${order.callbackPhone}` : ""}</p>
    ${order.delivery?.enabled ? `<p><strong>Delivery:</strong> ${order.delivery.address} - ${fmtMoney(order.delivery.fee)}</p>` : ""}
    ${order.notes ? `<p class="order-note"><strong>Comentario para cocina:</strong> ${order.notes}</p>` : ""}
    ${order.saleDiscount ? `<p><strong>Descuento venta:</strong> ${formatDiscountPercent(orderDiscountPercent(order))}% (-${fmtMoney(order.saleDiscount)})</p>` : ""}
    ${order.items.map((item) => `
      <section class="unit-card">
        ${renderCompactItemHtml(item, true)}
      </section>
    `).join("")}
    ${(order.manualCharges || []).length ? `
      <section class="unit-card">
        <h3>Ventas adicionales</h3>
        ${order.manualCharges.map((item) => `<p>${item.name}: <strong>${fmtMoney(item.amount)}</strong></p>`).join("")}
      </section>
    ` : ""}
  `;
}

function updateOrderDetailTimers(order) {
  if (!order || !$("#orderDialog").open) return;
  $("#orderTicketLabel").textContent = `${order.ticket} - ${elapsed(order.createdAt)}`;
}

async function notifyOrderReady(id) {
  const current = findOrder(id);
  if (!current || isReadyForDelivery(current)) return;
  const order = {
    ...current,
    status: READY_ORDER_STATUS,
    statusChangedAt: nowIso(),
    visible: true
  };
  try {
    const savedOrder = await patchOrder(order, "kitchen.ready");
    state.orders = state.orders.map((row) => row.id === order.id ? savedOrder : row);
    if (state.selectedOrder?.id === order.id) {
      state.selectedOrder = savedOrder;
      renderOrderDetail(savedOrder);
    }
    renderKitchen();
    renderReadyNotifications();
  } catch (error) {
    alert(`No se pudo avisar a Caja.\n\n${error.message}`);
  }
}

function confirmReadyOrder(id) {
  const selected = findOrder(id);
  if (!selected || isReadyForDelivery(selected)) return;
  confirmAction(
    "Avisar pedido listo",
    `Confirma que el pedido de ${selected.customerName} (${selected.ticket}) esta listo. Se notificara a Caja y se archivara en \"Notificados para entrega\".`,
    () => notifyOrderReady(id)
  );
}

function confirmDeliveredOrder(id) {
  const selected = findOrder(id);
  if (!selected) return;
  confirmAction("Borrar pedido entregado", "El pedido saldra de Cocina y Caja, pero quedara guardado para reportes.", async () => {
    const order = { ...selected, status: "Entregado", statusChangedAt: nowIso(), visible: false };
    state.orders = state.orders.map((row) => row.id === order.id ? order : row);
    await patchOrder(order, "kitchen.delivered");
    state.orders = await loadOrders();
    if ($("#orderDialog").open) $("#orderDialog").close();
    state.selectedOrder = null;
    renderAll();
  });
}

function deleteSelectedOrder() {
  if (state.selectedOrder) confirmDeliveredOrder(state.selectedOrder.id);
}

function renderDocuments() {
  const datePicker = $("#documentFilterDate");
  if (datePicker && !datePicker.value) {
    datePicker.value = businessDayKey();
  }
  const todayOrders = todaysOrders();
  const metrics = calculateMetrics(todayOrders);
  const shift = getShift();
  const expenses = getDailyExpenses();
  const expensesTotal = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const deliveryTotal = metrics.deliveryTotal;
  $("#kpiGrid").innerHTML = [
    ["Total vendido", fmtMoney(metrics.total)],
    ["Caja + apertura", fmtMoney(metrics.total + Number(shift.openingCash || 0))],
    ["Pedidos", metrics.orders],
    ["Tickets desde 03/07", Number(state.totalTickets || 0).toLocaleString("es-CL")],
    ["Productos", metrics.units],
    ["Ventas adicionales", fmtMoney(metrics.manualChargesTotal)],
    ["Descuentos ventas", fmtMoney(metrics.saleDiscountTotal)],
    ["Gastos dia", fmtMoney(expensesTotal)],
    ["Delivery", fmtMoney(deliveryTotal)],
    ["Ticket promedio", fmtMoney(metrics.average)]
  ].map(([label, value]) => `<div class="kpi"><span>${label}</span><strong>${value}</strong></div>`).join("");
  $("#paymentBreakdown").innerHTML = `
    <h3>Medios de pago</h3>
    <div>
      ${["Efectivo", "Transferencia", "Debito", "Otro"].map((method) => `
        <span>${method}: <strong>${fmtMoney(metrics.byPayment[method] || 0)}</strong></span>
      `).join("")}
    </div>
  `;
  $("#salesRows").innerHTML = todayOrders.map((order) => `
    <article class="document-order-card">
      <header>
        <div>
          <strong>${order.ticket}</strong>
          <span>${order.customerName}</span>
        </div>
        <strong class="document-order-total">${fmtMoney(order.total)}</strong>
      </header>
      <div class="document-order-meta">
        ${(() => { const status = documentStatus(order); return `<span class="document-status ${status.tone}">${status.label} · ${status.detail}</span>`; })()}
        <span>${new Date(order.createdAt).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}</span>
        <span>${order.paymentMethod}</span>
        <span>${order.source || "Presencial"}</span>
        ${fulfillmentTypeFor(order) ? `<span>${fulfillmentTypeFor(order)}</span>` : ""}
        ${scheduledTimeFor(order) ? `<span class="scheduled-document-label">Para las ${scheduledTimeFor(order)}</span>` : ""}
        ${order.saleDiscount ? `<span>Descuento ${formatDiscountPercent(orderDiscountPercent(order))}% (-${fmtMoney(order.saleDiscount)})</span>` : ""}
        ${order.delivery?.enabled ? `<span>Delivery: ${order.delivery.address}</span>` : ""}
      </div>
      ${order.notes ? `<p class="order-note"><strong>Comentario:</strong> ${order.notes}</p>` : ""}
      <div class="document-order-items">${(order.items || []).map((item) => renderCompactItemHtml(item, true)).join("")}</div>
      ${(order.manualCharges || []).length ? `<div class="document-order-items">${order.manualCharges.map((item) => `<div class="kitchen-item-line"><strong>${item.name}</strong><span>${fmtMoney(item.amount)}</span></div>`).join("")}</div>` : ""}
      <div class="document-order-actions">
        <button class="ghost small" data-doc-receipt="${order.id}">Ver e imprimir boleta</button>
        <button class="primary small" data-edit-order="${order.id}">Modificar pedido</button>
      </div>
    </article>
  `).join("") || `<div class="empty">No hay pedidos registrados en esta fecha.</div>`;
  $$("#salesRows [data-doc-receipt]").forEach((button) => button.addEventListener("click", () => openReceipt(findOrder(button.dataset.docReceipt))));
  $$("#salesRows [data-edit-order]").forEach((button) => button.addEventListener("click", () => requestEditOrder(button.dataset.editOrder)));
  renderDailyExpenses(expenses);
}

function renderDailyExpenses(expenses = getDailyExpenses()) {
  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  $("#dailyExpensesTotal").textContent = fmtMoney(total);
  $("#dailyExpensesList").innerHTML = expenses.map((expense) => `
    <div class="editor-row expense-row">
      <strong>${expense.description}</strong>
      <span>${fmtMoney(expense.amount)}</span>
      <small>${new Date(expense.createdAt).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}</small>
      <button class="danger small" data-delete-expense="${expense.id}">Eliminar descuento</button>
    </div>
  `).join("") || `<div class="empty">No hay gastos registrados hoy.</div>`;
  $$("#dailyExpensesList [data-delete-expense]").forEach((button) => button.addEventListener("click", () => deleteDailyExpense(button.dataset.deleteExpense)));
}

function findOrder(id) {
  return state.orders.find((order) => order.id === id);
}

function openReceipt(order) {
  if (!order) return;
  state.receiptOrder = order;
  $("#receiptTitle").textContent = `Pedido ${order.ticket}`;
  $("#receiptPreview").innerHTML = buildReceipt(order);
  $("#receiptDialog").showModal();
}

function buildReceipt(order) {
  const productsSubtotal = Number(order.subtotal ?? order.items.reduce((sum, item) => sum + item.total, 0));
  const saleDiscount = Number(order.saleDiscount || 0);
  const deliveryFee = Number(order.delivery?.fee || 0);
  const rawTotal = Math.max(0, productsSubtotal - saleDiscount + deliveryFee);
  return `
    <div class="receipt-logo-wrap">
      <img src="assets/logo.png" alt="Donde la Vivi">
      <strong>Donde la Vivi</strong>
      <span>Sabor y Calidad</span>
    </div>
    <div class="receipt-separator"></div>
    <p><strong>Ticket:</strong> ${order.ticket}</p>
    <p><strong>Cliente:</strong> ${order.customerName}</p>
    ${order.delivery?.enabled ? `<p><strong>Direccion:</strong> ${order.delivery.address}</p>` : ""}
    <p><strong>Entrega:</strong> ${fulfillmentTypeFor(order) || "Sin especificar"}</p>
    ${scheduledTimeFor(order) ? `<p><strong>Hora solicitada:</strong> ${scheduledTimeFor(order)}</p>` : ""}
    <p><strong>Origen:</strong> ${order.source || "Presencial"}${order.callbackPhone ? ` - ${order.callbackPhone}` : ""}</p>
    <p><strong>Fecha:</strong> ${new Date(order.createdAt).toLocaleString("es-CL")}</p>
    <p><strong>Pago:</strong> ${order.paymentMethod}</p>
    <div class="receipt-separator"></div>
    ${order.notes ? `<p><strong>Comentario:</strong> ${order.notes}</p>` : ""}
    ${order.items.map(renderReceiptItemHtml).join("")}
    ${(order.manualCharges || []).map((item) => `
      <section class="receipt-item">
        <div class="receipt-row">
          <strong>${item.name}</strong>
          <span>${fmtMoney(item.amount)}</span>
        </div>
        <small>Venta adicional</small>
      </section>
    `).join("")}
    <div class="receipt-separator"></div>
    <div class="receipt-row">
      <span>Total compra</span>
      <span>${fmtMoney(productsSubtotal)}</span>
    </div>
    ${saleDiscount ? `<div class="receipt-row"><span>Descuento (${formatDiscountPercent(orderDiscountPercent(order))}%)</span><span>-${fmtMoney(saleDiscount)}</span></div>` : ""}
    ${order.delivery?.enabled ? `<div class="receipt-row"><span>Cargo delivery</span><span>${fmtMoney(order.delivery.fee)}</span></div>` : ""}
    ${rawTotal !== Number(order.total) ? `<div class="receipt-row"><span>Redondeo</span><span>${fmtMoney(Number(order.total) - rawTotal)}</span></div>` : ""}
    <div class="receipt-row receipt-total">
      <strong>Total final</strong>
      <strong>${fmtMoney(order.total)}</strong>
    </div>
    <p class="receipt-thanks">Gracias por su compra</p>
    <section class="receipt-payment-check" aria-label="Espacio en blanco para marcar el pago a mano"></section>
  `;
}

async function copyReceipt() {
  const text = $("#receiptPreview").innerText.trim();
  try {
    await navigator.clipboard.writeText(text);
    alert("Boleta copiada.");
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    alert("Boleta copiada.");
  }
}

async function printReceipt() {
  if (!state.receiptOrder) return;
  if (!window.jspdf?.jsPDF) {
    alert("No se pudo cargar jsPDF para generar la boleta.");
    return;
  }
  const doc = await buildReceiptPdf(state.receiptOrder);
  doc.autoPrint();
  window.open(doc.output("bloburl"), "_blank");
}

async function buildReceiptPdf(order) {
  const { jsPDF } = window.jspdf;
  const lines = receiptTextLines(order);
  const height = Math.max(100, 48 + lines.reduce((sum, line) => {
    if (line.paymentBox) return sum + 33;
    return sum + (line.spacer ? 4 : Math.max(4, Math.ceil(String(line.text || "").length / 32) * 4));
  }, 0));
  const doc = new jsPDF({ unit: "mm", format: [58, height] });
  let y = 6;
  doc.setTextColor(0, 0, 0);
  await addReceiptLogo(doc);
  y = 34;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Donde la Vivi", 29, y, { align: "center" });
  y += 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("Sabor y Calidad", 29, y, { align: "center" });
  y += 5;
  lines.forEach((line) => {
    if (line.paymentBox) {
      y += 2;
      doc.setDrawColor(0);
      doc.setLineWidth(0.35);
      doc.rect(3, y, 52, 28);
      y += 30;
      return;
    }
    if (line.spacer) {
      drawReceiptSeparator(doc, y);
      y += 4;
      return;
    }
    doc.setFont("courier", "bold");
    doc.setFontSize(line.size || 8);
    const wrapped = doc.splitTextToSize(line.text, line.width || 52);
    doc.text(wrapped, line.align === "center" ? 29 : 3, y, { align: line.align || "left" });
    y += wrapped.length * (line.size && line.size > 8 ? 5 : 4);
  });
  return doc;
}

async function addReceiptLogo(doc) {
  try {
    const image = await fetch("assets/logo.png").then((response) => response.blob());
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(image);
    });
    doc.addImage(dataUrl, "PNG", 16.5, 3, 25, 25);
  } catch {
    // La boleta sigue funcionando aunque el logo no se pueda leer.
  }
}

function drawReceiptSeparator(doc, y) {
  doc.setDrawColor(0);
  doc.setLineWidth(0.1);
  doc.line(3, y, 55, y);
}

function receiptTextLines(order) {
  const productsSubtotal = Number(order.subtotal ?? order.items.reduce((sum, item) => sum + item.total, 0));
  const saleDiscount = Number(order.saleDiscount || 0);
  const deliveryFee = Number(order.delivery?.fee || 0);
  const rawTotal = Math.max(0, productsSubtotal - saleDiscount + deliveryFee);
  return [
    { spacer: true },
    { text: `Ticket: ${order.ticket}`, bold: true },
    { text: `Cliente: ${order.customerName}` },
    ...(order.delivery?.enabled ? [{ text: `Direccion: ${order.delivery.address}` }] : []),
    { text: `Entrega: ${fulfillmentTypeFor(order) || "Sin especificar"}` },
    ...(scheduledTimeFor(order) ? [{ text: `Hora solicitada: ${scheduledTimeFor(order)}`, bold: true }] : []),
    { text: `Origen: ${order.source || "Presencial"}${order.callbackPhone ? ` - ${order.callbackPhone}` : ""}` },
    { text: `Fecha: ${new Date(order.createdAt).toLocaleString("es-CL")}` },
    { text: `Pago: ${order.paymentMethod}` },
    ...(order.notes ? [{ text: `Comentario: ${order.notes}` }] : []),
    { spacer: true },
    ...order.items.flatMap((item) => {
      const compact = compactItemLines(item);
      return [
        { text: `${compact.title} ${fmtMoney(item.total)}`, bold: true },
        ...compact.details.map((line) => ({ text: `- ${line}` }))
      ];
    }),
    ...(order.manualCharges || []).flatMap((item) => [
      { text: `${item.name} ${fmtMoney(item.amount)}`, bold: true },
      { text: "Venta adicional" }
    ]),
    { spacer: true },
    { text: `Total compra: ${fmtMoney(productsSubtotal)}` },
    ...(saleDiscount ? [{ text: `Descuento (${formatDiscountPercent(orderDiscountPercent(order))}%): -${fmtMoney(saleDiscount)}` }] : []),
    ...(order.delivery?.enabled ? [{ text: `Cargo delivery: ${fmtMoney(order.delivery.fee)}` }] : []),
    ...(rawTotal !== Number(order.total) ? [{ text: `Redondeo: ${fmtMoney(Number(order.total) - rawTotal)}` }] : []),
    { text: `TOTAL FINAL: ${fmtMoney(order.total)}`, bold: true, size: 10 },
    { text: "Gracias por su compra", align: "center" },
    { paymentBox: true }
  ];
}

function todaysOrders() {
  const key = todayKey();
  return state.orders.filter((order) => order.createdAt && (order.businessDate || businessDayKey(order.createdAt)) === key);
}

function calculateMetrics(orders) {
  const byCategory = {};
  const byPayment = {};
  let units = 0;
  let deliveryTotal = 0;
  let saleDiscountTotal = 0;
  let manualChargesTotal = 0;
  const total = orders.reduce((sum, order) => {
    byPayment[order.paymentMethod] = (byPayment[order.paymentMethod] || 0) + order.total;
    deliveryTotal += Number(order.delivery?.fee || 0);
    saleDiscountTotal += Number(order.saleDiscount || 0);
    manualChargesTotal += (order.manualCharges || []).reduce((chargeSum, charge) => chargeSum + Number(charge.amount || 0), 0);
    order.items.forEach((item) => {
      units += item.quantity;
      byCategory[item.categoryName] = (byCategory[item.categoryName] || 0) + item.quantity;
    });
    return sum + order.total;
  }, 0);
  return { total, orders: orders.length, units, average: orders.length ? total / orders.length : 0, byCategory, byPayment, deliveryTotal, saleDiscountTotal, manualChargesTotal };
}

function todayKey() {
  const picker = $("#documentFilterDate");
  return picker && picker.value ? picker.value : businessDayKey();
}

function getDailyExpenses() {
  return state.expenses || [];
}

async function loadDailyExpenses() {
  return api(`expenses.php?date=${todayKey()}`);
}

function openDailyExpenseDialog() {
  if (!getShift().open) return alert("Debes iniciar ventas antes de registrar gastos.");
  $("#dailyExpenseDescription").value = "";
  $("#dailyExpenseAmount").value = "";
  $("#dailyExpenseDialog").showModal();
}

async function addDailyExpense() {
  const description = $("#dailyExpenseDescription").value.trim();
  const amount = Number($("#dailyExpenseAmount").value || 0);
  if (!description) return alert("Ingresa el detalle del gasto.");
  if (!amount || amount <= 0) return alert("Ingresa un monto valido.");
  await api(`expenses.php?date=${todayKey()}`, { method: "POST", body: { description, amount } });
  state.expenses = await loadDailyExpenses();
  $("#dailyExpenseDialog").close();
  renderDocuments();
}

function deleteDailyExpense(id) {
  confirmAction("Eliminar gasto", "Este gasto dejara de descontarse del cierre del dia.", async () => {
    await api(`expenses.php?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    state.expenses = await loadDailyExpenses();
    renderDocuments();
  });
}

function getShift() {
  return state.shift || { open: false, openingCash: 0, openedAt: null, lastClosedAt: null };
}

async function loadShift() {
  const shift = await api("shift.php");
  const today = businessDayKey();
  if (shift.open && shift.businessDate && shift.businessDate !== today) return { ...shift, open: false };
  return shift;
}

function renderShift() {
  const shift = getShift();
  $("#shiftStatus").textContent = shift.open ? "Ventas abiertas" : "Caja cerrada";
  $("#shiftMeta").textContent = shift.open ? `Apertura ${fmtMoney(shift.openingCash)} - ${elapsed(shift.openedAt)}` : "Debes iniciar ventas para vender";
  $("#openShiftBtn").style.display = shift.open ? "none" : "block";
  $("#nextTicket").textContent = nextTicket();
}

async function openShift() {
  const confirmButton = $("#confirmOpenShiftBtn");
  if (confirmButton.disabled) return;
  const amount = Number($("#openingCashInput").value || 0);
  const originalLabel = confirmButton.textContent;
  confirmButton.disabled = true;
  confirmButton.textContent = "Abriendo...";
  try {
    state.shift = await api("shift.php?action=open", { method: "POST", body: { openingCash: amount, lastClosedAt: getShift().lastClosedAt || null } });
    setDbConnected(true);
    $("#openShiftDialog").close();
    renderShift();
  } catch (error) {
    alert(`No se pudo iniciar ventas.\n\n${error.message}\n\nRevisa que MySQL y Apache esten encendidos.`);
  } finally {
    confirmButton.disabled = false;
    confirmButton.textContent = originalLabel;
  }
}

function openCloseShift() {
  const orders = todaysOrders();
  const metrics = calculateMetrics(orders);
  const deductions = state.data.settings.dailyDeductions;
  const expenses = getDailyExpenses();
  const deductionTotal = deductions.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const openingCash = getShift().openingCash || 0;
  const expensesTotal = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const deliveryTotal = metrics.deliveryTotal || 0;
  const cashBase = metrics.total + openingCash;
  const afterDeductions = cashBase - deductionTotal - expensesTotal - deliveryTotal;
  const saving = Math.max(0, afterDeductions * (Number(state.data.settings.savingPercentAfterDeductions || 0) / 100));
  const discountSummary = buildCloseDiscountSummary(deductions, expenses, deliveryTotal, saving);
  $("#closeShiftSummary").innerHTML = `
    <div class="kpi-grid">
      <div class="kpi"><span>Ventas</span><strong>${fmtMoney(metrics.total)}</strong></div>
      <div class="kpi"><span>Total ventas + apertura</span><strong>${fmtMoney(cashBase)}</strong></div>
      <div class="kpi"><span>Ventas adicionales</span><strong>${fmtMoney(metrics.manualChargesTotal)}</strong></div>
      <div class="kpi"><span>Descuentos en ventas</span><strong>${fmtMoney(metrics.saleDiscountTotal)}</strong></div>
      <div class="kpi"><span>Descuento total</span><strong>${fmtMoney(discountSummary.total)}</strong></div>
      <div class="kpi"><span>Gastos dia</span><strong>${fmtMoney(expensesTotal)}</strong></div>
      <div class="kpi"><span>Delivery a pagar</span><strong>${fmtMoney(deliveryTotal)}</strong></div>
      <div class="kpi"><span>Ahorro ${state.data.settings.savingPercentAfterDeductions}%</span><strong>${fmtMoney(saving)}</strong></div>
      <div class="kpi"><span>Apertura incluida</span><strong>${fmtMoney(openingCash)}</strong></div>
    </div>
    <div class="unit-card discount-box">
      <h3>Descuento total: <strong>${fmtMoney(discountSummary.total)}</strong></h3>
      ${discountSummary.rows.map((row, index) => `<p>Descuento ${index + 1}: ${row.label}: <strong>${fmtMoney(row.amount)}</strong></p>`).join("") || "<p>Sin descuentos.</p>"}
    </div>
    <div class="unit-card">
      <h3>Medios de pago</h3>
      ${["Efectivo", "Transferencia", "Debito", "Otro"].map((method) => `<p>${method}: <strong>${fmtMoney(metrics.byPayment[method] || 0)}</strong></p>`).join("")}
    </div>
    <div class="unit-card">
      <h3>Gastos del dia</h3>
      ${expenses.map((expense) => `<p>${expense.description}: <strong>${fmtMoney(expense.amount)}</strong></p>`).join("") || "<p>Sin gastos diarios.</p>"}
      <p>Delivery variable: <strong>${fmtMoney(deliveryTotal)}</strong></p>
    </div>
  `;
  $("#closeShiftDialog").showModal();
}

function buildCloseDiscountSummary(deductions, expenses, deliveryTotal, saving, tomorrowCash = 0) {
  const rows = [
    ...deductions.map((item) => ({ label: item.name, amount: Number(item.amount || 0) })),
    ...expenses.map((item) => ({ label: `Gasto dia - ${item.description}`, amount: Number(item.amount || 0) })),
    ...(deliveryTotal ? [{ label: "Delivery a pagar", amount: Number(deliveryTotal || 0) }] : []),
    ...(saving ? [{ label: `Ahorro ${state.data.settings.savingPercentAfterDeductions}%`, amount: Number(saving || 0) }] : []),
    ...(tomorrowCash ? [{ label: "Saldo reservado manana", amount: Number(tomorrowCash || 0) }] : [])
  ].filter((row) => row.amount > 0);
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}

async function closeShift() {
  confirmAction("Cerrar turno", "Se exportara un PDF, se ocultaran los pedidos activos y no podras vender hasta iniciar ventas nuevamente.", async () => {
    const tomorrowCash = Number($("#tomorrowCashInput").value || 0);
    const closeOrders = todaysOrders();
    const closeMetrics = calculateMetrics(closeOrders);
    const closeExpenses = getDailyExpenses();
    const closeReport = await exportDailyPdf(tomorrowCash, { download: false });
    await api("shift.php?action=close", {
      method: "POST",
      body: {
        tomorrowCash,
        openingCash: getShift().openingCash || 0,
        expenses: closeExpenses,
        deliveryTotal: closeMetrics.deliveryTotal,
        paymentTotals: closeMetrics.byPayment,
        orders: closeOrders,
        shiftDate: todayKey(),
        document: closeReport.document,
        closeSummary: closeReport.summary
      }
    });
    closeReport.doc.save(closeReport.document.filename);
    state.shift = await loadShift();
    state.orders = await loadOrders();
    state.expenses = await loadDailyExpenses();
    $("#closeShiftDialog").close();
    renderAll();
  });
}

async function exportDailyPdf(tomorrowCash, options = {}) {
  if (!window.jspdf?.jsPDF) throw new Error("No se pudo cargar jsPDF. Actualiza la página para generar el PDF del cierre.");
  const { jsPDF } = window.jspdf;
  const orders = todaysOrders();
  const metrics = calculateMetrics(orders);
  const deductions = state.data.settings.dailyDeductions;
  const expenses = getDailyExpenses();
  const deductionTotal = deductions.reduce((sum, d) => sum + Number(d.amount || 0), 0);
  const openingCash = getShift().openingCash || 0;
  const expensesTotal = expenses.reduce((sum, d) => sum + Number(d.amount || 0), 0);
  const deliveryTotal = metrics.deliveryTotal || 0;
  const cashBase = metrics.total + openingCash;
  const afterDeductions = cashBase - deductionTotal - expensesTotal - deliveryTotal;
  const saving = Math.max(0, afterDeductions * (Number(state.data.settings.savingPercentAfterDeductions || 0) / 100));
  const discountSummary = buildCloseDiscountSummary(deductions, expenses, deliveryTotal, saving, tomorrowCash);
  const available = cashBase - discountSummary.total;
  const doc = new jsPDF();
  const dateLabel = new Date().toLocaleDateString("es-CL");
  doc.setFontSize(18);
  doc.text("Informe diario - Donde la Vivi", 14, 18);
  doc.setFontSize(11);
  doc.text(`Fecha: ${dateLabel}`, 14, 27);
  doc.text(`Total vendido: ${fmtMoney(metrics.total)}`, 14, 35);
  doc.text(`Total ventas (+ monto apertura): ${fmtMoney(cashBase)} (${fmtMoney(metrics.total)} + ${fmtMoney(openingCash)})`, 14, 43);
  doc.text(`Pedidos: ${metrics.orders} | Productos: ${metrics.units} | Ticket promedio: ${fmtMoney(metrics.average)}`, 14, 51);
  doc.autoTable({
    startY: 60,
    head: [["Concepto", "Monto"]],
    body: [
      ["Ventas del dia", fmtMoney(metrics.total)],
      ["Ventas adicionales incluidas", fmtMoney(metrics.manualChargesTotal)],
      ["Descuentos aplicados en ventas", fmtMoney(metrics.saleDiscountTotal)],
      ["+ Monto apertura", fmtMoney(openingCash)],
      ["Total Ventas (+ Monto de apertura)", fmtMoney(cashBase)],
      ["-Descuento total", fmtMoney(discountSummary.total)],
      ["Disponible final", fmtMoney(available)]
    ]
  });
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 10,
    head: [[`Descuento total: ${fmtMoney(discountSummary.total)}`, "Monto"]],
    body: discountSummary.rows.map((row, index) => [`Descuento ${index + 1}: ${row.label}`, fmtMoney(row.amount)])
  });
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 10,
    head: [["Medio de pago", "Monto"]],
    body: ["Efectivo", "Transferencia", "Debito", "Otro"].map((method) => [method, fmtMoney(metrics.byPayment[method] || 0)])
  });
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 10,
    head: [["Categoria", "Unidades vendidas"]],
    body: Object.entries(metrics.byCategory)
  });
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 10,
    head: [["Ticket", "Cliente", "Origen", "Delivery", "Pago", "Total", "Hora"]],
    body: orders.map((order) => [
      order.ticket,
      order.customerName,
      order.source || "Presencial",
      order.delivery?.enabled ? fmtMoney(order.delivery.fee) : "$0",
      order.paymentMethod,
      fmtMoney(order.total),
      new Date(order.createdAt).toLocaleTimeString("es-CL")
    ])
  });
  const filename = `cierre-donde-la-vivi-${todayKey()}.pdf`;
  const document = { filename, mimeType: "application/pdf", data: doc.output("datauristring").split(",")[1] };
  if (options.download !== false) doc.save(filename);
  return { doc, document, summary: {
    total: metrics.total, orders: metrics.orders, units: metrics.units, average: metrics.average,
    openingCash, expensesTotal, deliveryTotal, saving, tomorrowCash,
    deductionTotal: discountSummary.total, available,
    manualChargesTotal: metrics.manualChargesTotal, saleDiscountTotal: metrics.saleDiscountTotal,
    byPayment: metrics.byPayment
  } };
}

function renderSettings() {
  renderConnectionSettings();
  $("#themeMode").value = store.get("theme-mode", "system");
  $("#savingPercentInput").value = String(Number(state.data.settings.savingPercentAfterDeductions || 0));
  $("#totalTicketsSetting").textContent = Number(state.totalTickets || 0).toLocaleString("es-CL");
  const groups = getMainCategoryDefinitions();
  $("#categoryEditor").innerHTML = groups.map((group) => {
    const catalogGroup = getCatalogGroups().find((candidate) => candidate.id === group.id) || { ...group, categories: [] };
    const entries = getOrderedGroupEntries(catalogGroup);
    return `
      <section class="settings-catalog-group">
        <div class="settings-category-head">
          <strong>${group.name}</strong>
          <div class="row-actions">
            <button class="ghost small" data-edit-main-category="${group.id}">Editar</button>
            <button class="danger small" data-delete-main-category="${group.id}">Quitar</button>
          </div>
        </div>
        ${entries.map((entry) => entry.type === "folder" ? renderSettingsFolder(group.id, entry) : renderSettingsCategoryRow(group.id, entry, `category:${entry.id}`)).join("") || `<div class="empty compact-empty">Sin subcategorias.</div>`}
      </section>
    `;
  }).join("");
  $("#deductionsList").innerHTML = state.data.settings.dailyDeductions.map((d) => `
    <div class="editor-row" data-deduction="${d.id}">
      <strong>${d.name}</strong>
      <span>${fmtMoney(d.amount)}</span>
      <div class="row-actions"><button class="ghost small" data-edit-deduction="${d.id}">Editar</button><button class="danger small" data-delete-deduction="${d.id}">Quitar</button></div>
    </div>
  `).join("");
  $("#addonsEditor").innerHTML = state.data.addOns.map((a) => `
    <div class="editor-row" data-addon="${a.id}">
      <strong>${a.name}</strong>
      <span>${fmtMoney(a.price)}</span>
      <div class="row-actions"><button class="ghost small" data-edit-addon="${a.id}">Editar</button><button class="danger small" data-delete-addon="${a.id}">Quitar</button></div>
    </div>
  `).join("");
  $("#meatsEditor").innerHTML = (state.data.meats || []).map((meat) => `
    <div class="editor-row" data-meat="${meat.id}">
      <strong>${meat.name}</strong>
      <div class="row-actions"><button class="ghost small" data-edit-meat="${meat.id}">Editar</button><button class="danger small" data-delete-meat="${meat.id}">Quitar</button></div>
    </div>
  `).join("") || `<div class="empty compact-empty">Agrega al menos una carne.</div>`;
  $("#productEditor").innerHTML = getCatalogGroups().map((group) => `
    <section class="settings-catalog-group">
      <h3>${group.name}</h3>
      ${group.categories.map((cat) => `
        <div class="settings-catalog-category">
          <div class="settings-category-head">
            <strong>${cat.name}</strong>
            <button class="ghost small" data-move-category="${cat.id}">Mover Subcategoria</button>
          </div>
          ${cat.items.map((item) => `
            <div class="editor-row" data-product-edit="${cat.id}:${item.id}">
              <strong>${item.name}</strong>
              <span>${fmtMoney(item.price)}</span>
              ${cat.id === "promociones" ? `<small>Total normal: ${fmtMoney(calculatePromoNormalTotal(item))}. Componentes: ${(item.components || []).map((c) => c.name).join(" + ") || item.name}</small>` : `<small>${(item.baseIngredients || []).join(", ") || "Sin descripcion"}</small>`}
              <div class="row-actions"><button class="ghost small" data-edit-product="${cat.id}:${item.id}">Editar</button><button class="danger small" data-delete-product="${cat.id}:${item.id}">Quitar</button></div>
            </div>
          `).join("")}
        </div>
      `).join("")}
    </section>
  `).join("");
  bindSettingsButtons();
}

function renderOrderButtons(containerId, entryKey) {
  return `<span class="order-buttons" aria-label="Cambiar orden">
    <button class="ghost small" type="button" title="Subir" aria-label="Subir" data-order-container="${containerId}" data-order-entry="${entryKey}" data-order-direction="-1">↑</button>
    <button class="ghost small" type="button" title="Bajar" aria-label="Bajar" data-order-container="${containerId}" data-order-entry="${entryKey}" data-order-direction="1">↓</button>
  </span>`;
}

function renderSettingsCategoryRow(containerId, category, entryKey = `category:${category.id}`) {
  return `<div class="editor-row">
    <strong>${category.name}</strong>
    <span>${category.items.length} productos</span>
    <div class="row-actions">
      ${renderOrderButtons(containerId, entryKey)}
      <button class="ghost small" data-edit-subcategory="${category.id}">Editar</button>
      <button class="ghost small" data-move-category="${category.id}">Mover</button>
      <button class="danger small" data-delete-subcategory="${category.id}">Quitar</button>
    </div>
  </div>`;
}

function renderSettingsFolder(groupId, folder) {
  return `<div class="settings-folder">
    <div class="settings-category-head">
      <div><strong>${folder.name}</strong><small>${folder.categories.length} ${folder.categories.length === 1 ? "subcategoria" : "subcategorias"} · ${folder.productCount} productos</small></div>
      <div class="row-actions">
        ${renderOrderButtons(groupId, `folder:${folder.id}`)}
        <button class="ghost small" data-edit-folder="${folder.id}">Editar grupo</button>
        <button class="danger small" data-delete-folder="${folder.id}">Desagrupar</button>
      </div>
    </div>
    ${folder.categories.map((category) => renderSettingsCategoryRow(`folder:${folder.id}`, category, `category:${category.id}`)).join("") || `<div class="empty compact-empty">Mueve subcategorias a este grupo.</div>`}
  </div>`;
}

function categoryOptionsGrouped(selectedId = "") {
  return getCatalogGroups().map((group) => `
    <optgroup label="${group.name}">
      ${group.categories.map((cat) => `<option value="${cat.id}" ${cat.id === selectedId ? "selected" : ""}>${cat.name}</option>`).join("")}
    </optgroup>
  `).join("");
}

function calculatePromoNormalTotal(item) {
  if (!item.components?.length) return Number(item.price || 0);
  return item.components.reduce((sum, component) => {
    const products = state.data.categories.flatMap((cat) => cat.items);
    const match = products.find((p) => p.id === component.productId) || products.find((p) => component.name.toLowerCase().includes(p.name.toLowerCase()));
    return sum + Number(match?.price || 0);
  }, 0);
}

function getConnectionSettings() {
  return store.get("connection-settings", {
    apiBaseUrl: "",
    host: "192.168.0.200",
    database: "donde_la_vivi_pos",
    user: "Caja",
    password: "0626",
    charset: "utf8mb4"
  });
}

function renderConnectionSettings() {
  const config = getConnectionSettings();
  $("#apiBaseUrl").value = config.apiBaseUrl || "";
  $("#dbHost").value = config.host || "192.168.0.200";
  $("#dbName").value = config.database || "donde_la_vivi_pos";
  $("#dbUser").value = config.user || "Caja";
  $("#dbPassword").value = config.password ?? "0626";
  $("#dbCharset").value = config.charset || "utf8mb4";
}

function readConnectionForm() {
  return {
    apiBaseUrl: $("#apiBaseUrl").value.trim().replace(/\/$/, ""),
    host: $("#dbHost").value.trim(),
    database: $("#dbName").value.trim(),
    user: $("#dbUser").value.trim(),
    password: $("#dbPassword").value,
    charset: $("#dbCharset").value.trim() || "utf8mb4"
  };
}

async function saveConnectionSettings() {
  const config = readConnectionForm();
  store.set("connection-settings", config);
  state.usingApi = true;
  setConnectionStatus("Guardando conexion...", "muted");
  try {
    await api("db_config.php", { method: "POST", body: config });
    setConnectionStatus("Conexion guardada en el servidor.", "ok");
    await loadServerState();
    renderAll();
  } catch (error) {
    setDbConnected(false, error.message);
    setConnectionStatus("No pude guardar o conectar con MySQL.", "warn");
  }
}

async function testConnectionSettings() {
  const config = readConnectionForm();
  store.set("connection-settings", config);
  state.usingApi = true;
  setConnectionStatus("Probando conexion...", "muted");
  try {
    const result = await api("db_config.php?action=test", { method: "POST", body: config });
    setConnectionStatus(result.ok ? "Conexion correcta con MySQL." : "No se pudo conectar.", result.ok ? "ok" : "warn");
    setDbConnected(!!result.ok);
  } catch (error) {
    setDbConnected(false, error.message);
    setConnectionStatus("No se pudo probar la conexion. Revisa la URL del backend o PHP.", "warn");
  }
}

function setConnectionStatus(text, tone = "muted") {
  const el = $("#connectionStatus");
  el.textContent = text;
  el.dataset.tone = tone;
}

function setDbConnected(connected, message = "") {
  state.dbConnected = connected;
  const dot = $("#dbIndicator");
  if (!dot) return;
  dot.classList.toggle("online", connected);
  dot.classList.toggle("offline", !connected);
  dot.title = connected ? "Base de datos conectada" : `Base de datos sin conexion${message ? `: ${message}` : ""}`;
}

function bindSettingsButtons() {
  $$("[data-move-category]").forEach((b) => b.onclick = () => openMoveCategoryDialog(b.dataset.moveCategory));
  $$("[data-edit-folder]").forEach((b) => b.onclick = () => openSubcategoryFolderEditor(b.dataset.editFolder));
  $$("[data-delete-folder]").forEach((b) => b.onclick = () => deleteSubcategoryFolder(b.dataset.deleteFolder));
  $$("[data-order-entry]").forEach((b) => b.onclick = () => moveCategoryEntry(b.dataset.orderContainer, b.dataset.orderEntry, Number(b.dataset.orderDirection)));
  $$("[data-edit-main-category]").forEach((b) => b.onclick = () => openMainCategoryEditor(b.dataset.editMainCategory));
  $$("[data-delete-main-category]").forEach((b) => b.onclick = () => deleteMainCategory(b.dataset.deleteMainCategory));
  $$("[data-edit-subcategory]").forEach((b) => b.onclick = () => openSubcategoryEditor(b.dataset.editSubcategory));
  $$("[data-delete-subcategory]").forEach((b) => b.onclick = () => deleteSubcategory(b.dataset.deleteSubcategory));
  $$("[data-edit-deduction]").forEach((b) => b.onclick = () => openDeductionEditor(b.dataset.editDeduction));
  $$("[data-delete-deduction]").forEach((b) => b.onclick = () => { state.data.settings.dailyDeductions = state.data.settings.dailyDeductions.filter((d) => d.id !== b.dataset.deleteDeduction); markSettingsDirty(); renderSettings(); });
  $$("[data-edit-addon]").forEach((b) => b.onclick = () => openAddonEditor(b.dataset.editAddon));
  $$("[data-delete-addon]").forEach((b) => b.onclick = () => { state.data.addOns = state.data.addOns.filter((a) => a.id !== b.dataset.deleteAddon); markSettingsDirty(); renderSettings(); });
  $$("[data-edit-meat]").forEach((b) => b.onclick = () => openMeatEditor(b.dataset.editMeat));
  $$("[data-delete-meat]").forEach((b) => b.onclick = () => {
    if ((state.data.meats || []).length <= 1) return alert("Debe quedar al menos una carne disponible.");
    state.data.meats = state.data.meats.filter((item) => item.id !== b.dataset.deleteMeat);
    markSettingsDirty();
    renderSettings();
  });
  $$("[data-edit-product]").forEach((b) => b.onclick = () => {
    const [catId, itemId] = b.dataset.editProduct.split(":");
    openProductEditor(catId, itemId);
  });
  $$("[data-delete-product]").forEach((b) => b.onclick = () => {
    const [catId, itemId] = b.dataset.deleteProduct.split(":");
    const cat = state.data.categories.find((c) => c.id === catId);
    cat.items = cat.items.filter((i) => i.id !== itemId);
    markSettingsDirty();
    renderSettings();
    renderProducts();
  });
}

function markSettingsDirty() {
  // Los cambios quedan en memoria hasta usar "Guardar ajustes completos".
}

function openMainCategoryEditor(id = null) {
  const item = id ? getMainCategoryDefinitions().find((group) => group.id === id) : null;
  state.settingsEditor = { type: "main-category", id };
  $("#mainCategoryEditorTitle").textContent = item ? "Editar categoria" : "Nueva categoria";
  $("#mainCategoryEditorName").value = item?.name || "";
  $("#mainCategoryEditorDialog").showModal();
}

function saveMainCategory() {
  const name = $("#mainCategoryEditorName").value.trim();
  if (!name) return alert("Ingresa el nombre de la categoria.");
  state.data.settings.mainCategories = [...getMainCategoryDefinitions()];
  const existingId = state.settingsEditor.id;
  if (existingId) {
    const item = state.data.settings.mainCategories.find((group) => group.id === existingId);
    if (item) item.name = name;
  } else {
    let id = slug(name) || `categoria-${Date.now()}`;
    if (state.data.settings.mainCategories.some((group) => group.id === id)) id = `${id}-${Date.now()}`;
    state.data.settings.mainCategories.push({ id, name });
  }
  $("#mainCategoryEditorDialog").close();
  markSettingsDirty();
  renderAll();
}

function deleteMainCategory(id) {
  const assigned = getCatalogGroups().find((group) => group.id === id)?.categories || [];
  if (assigned.length || getSubcategoryFolders(id).length) return alert("Mueve o elimina sus subcategorias y grupos internos antes de quitar esta categoria.");
  if (getMainCategoryDefinitions().length <= 1) return alert("Debe existir al menos una categoria principal.");
  confirmAction("Quitar categoria", "Se quitara de la lista cuando guardes los ajustes.", () => {
    state.data.settings.mainCategories = getMainCategoryDefinitions().filter((group) => group.id !== id);
    markSettingsDirty();
    renderAll();
  });
}

function openSubcategoryFolderEditor(id = null) {
  const folder = id ? getSubcategoryFolders().find((item) => item.id === id) : null;
  state.settingsEditor = { type: "subcategory-folder", id };
  $("#subcategoryFolderTitle").textContent = folder ? "Editar grupo interno" : "Nuevo grupo interno";
  $("#subcategoryFolderParent").innerHTML = getMainCategoryDefinitions().map((group) =>
    `<option value="${group.id}" ${group.id === folder?.parentId ? "selected" : ""}>${group.name}</option>`
  ).join("");
  $("#subcategoryFolderName").value = folder?.name || "";
  $("#subcategoryFolderDialog").showModal();
}

function saveSubcategoryFolder() {
  const name = $("#subcategoryFolderName").value.trim();
  const parentId = $("#subcategoryFolderParent").value;
  if (!name || !parentId) return alert("Completa el nombre y la categoria principal.");
  const folders = state.data.settings.subcategoryFolders;
  const existingId = state.settingsEditor.id;
  const existing = folders.find((folder) => folder.id === existingId);
  let id = existingId || slug(name) || `grupo-${Date.now()}`;
  if (!existingId && folders.some((folder) => folder.id === id)) id = `${id}-${Date.now()}`;
  const previousParent = existing?.parentId;
  const next = { id, name, parentId, categoryIds: existing?.categoryIds || [] };
  if (existing) Object.assign(existing, next);
  else folders.push(next);
  next.categoryIds.forEach((categoryId) => { state.data.settings.categoryGroups[categoryId] = parentId; });
  if (previousParent && previousParent !== parentId) removeOrderEntry(previousParent, `folder:${id}`);
  ensureOrderEntry(parentId, `folder:${id}`);
  $("#subcategoryFolderDialog").close();
  markSettingsDirty();
  renderAll();
}

function deleteSubcategoryFolder(id) {
  const folder = getSubcategoryFolders().find((item) => item.id === id);
  if (!folder) return;
  confirmAction("Desagrupar subcategorias", `Las subcategorias de "${folder.name}" volveran a ${getMainCategoryDefinitions().find((group) => group.id === folder.parentId)?.name || "su categoria principal"}. No se borrara ningun producto.`, () => {
    state.data.settings.subcategoryFolders = getSubcategoryFolders().filter((item) => item.id !== id);
    removeOrderEntry(folder.parentId, `folder:${id}`);
    (folder.categoryIds || []).forEach((categoryId) => ensureOrderEntry(folder.parentId, `category:${categoryId}`));
    markSettingsDirty();
    renderAll();
  });
}

function getContainerOrder(containerId) {
  if (containerId.startsWith("folder:")) {
    const folder = getSubcategoryFolders().find((item) => item.id === containerId.slice(7));
    return (folder?.categoryIds || []).map((id) => `category:${id}`);
  }
  const group = getCatalogGroups().find((item) => item.id === containerId) || { id: containerId, categories: [] };
  return getOrderedGroupEntries(group).map((entry) => `${entry.type}:${entry.id}`);
}

function setContainerOrder(containerId, order) {
  if (containerId.startsWith("folder:")) {
    const folder = getSubcategoryFolders().find((item) => item.id === containerId.slice(7));
    if (folder) folder.categoryIds = order.filter((key) => key.startsWith("category:")).map((key) => key.slice(9));
    return;
  }
  state.data.settings.categoryOrder[containerId] = order;
}

function ensureOrderEntry(containerId, entryKey) {
  const order = getContainerOrder(containerId);
  if (!order.includes(entryKey)) order.push(entryKey);
  setContainerOrder(containerId, order);
}

function removeOrderEntry(containerId, entryKey) {
  setContainerOrder(containerId, getContainerOrder(containerId).filter((key) => key !== entryKey));
}

function removeCategoryFromOrganization(categoryId) {
  state.data.settings.subcategoryFolders.forEach((folder) => {
    folder.categoryIds = (folder.categoryIds || []).filter((id) => id !== categoryId);
  });
  Object.keys(state.data.settings.categoryOrder || {}).forEach((containerId) => removeOrderEntry(containerId, `category:${categoryId}`));
}

function moveCategoryEntry(containerId, entryKey, direction) {
  const order = getContainerOrder(containerId);
  const index = order.indexOf(entryKey);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= order.length) return;
  [order[index], order[target]] = [order[target], order[index]];
  setContainerOrder(containerId, order);
  markSettingsDirty();
  renderAll();
}

function openSubcategoryEditor(id = null) {
  const item = id ? state.data.categories.find((cat) => cat.id === id) : null;
  const currentGroup = item ? getCatalogGroups().find((group) => group.categories.some((cat) => cat.id === id))?.id : "";
  state.settingsEditor = { type: "subcategory", id };
  $("#subcategoryEditorTitle").textContent = item ? "Editar subcategoria" : "Nueva subcategoria";
  $("#subcategoryParent").innerHTML = getMainCategoryDefinitions().map((group) =>
    `<option value="${group.id}" ${group.id === currentGroup ? "selected" : ""}>${group.name}</option>`
  ).join("");
  $("#subcategoryName").value = item?.name || "";
  $("#subcategoryDescription").value = item?.description || "";
  $("#subcategoryEditorDialog").showModal();
}

function saveSubcategory() {
  const name = $("#subcategoryName").value.trim();
  const parentId = $("#subcategoryParent").value;
  if (!name || !parentId) return alert("Completa el nombre y la categoria principal.");
  const existingId = state.settingsEditor.id;
  let id = existingId || slug(name) || `subcategoria-${Date.now()}`;
  if (!existingId && state.data.categories.some((cat) => cat.id === id)) id = `${id}-${Date.now()}`;
  const next = {
    id,
    name,
    description: $("#subcategoryDescription").value.trim(),
    items: existingId ? state.data.categories.find((cat) => cat.id === existingId)?.items || [] : []
  };
  const index = state.data.categories.findIndex((cat) => cat.id === id);
  if (index >= 0) state.data.categories[index] = next;
  else state.data.categories.push(next);
  const previousParent = existingId
    ? (state.data.settings.categoryGroups[id] || CATALOG_GROUPS.find((group) => group.match(next))?.id || "otros")
    : null;
  state.data.settings.categoryGroups[id] = parentId;
  if (!existingId || previousParent !== parentId) {
    removeCategoryFromOrganization(id);
    ensureOrderEntry(parentId, `category:${id}`);
  }
  $("#subcategoryEditorDialog").close();
  markSettingsDirty();
  renderAll();
}

function deleteSubcategory(id) {
  const category = state.data.categories.find((cat) => cat.id === id);
  if (!category) return;
  if (category.items.length) return alert("Mueve o elimina sus productos antes de quitar esta subcategoria.");
  confirmAction("Quitar subcategoria", "Se quitara de la lista cuando guardes los ajustes.", () => {
    state.data.categories = state.data.categories.filter((cat) => cat.id !== id);
    removeCategoryFromOrganization(id);
    delete state.data.settings.categoryGroups[id];
    markSettingsDirty();
    renderAll();
  });
}

function openMoveCategoryDialog(categoryId) {
  const category = state.data.categories.find((cat) => cat.id === categoryId);
  if (!category) return;
  const currentGroup = getCatalogGroups().find((group) => group.categories.some((cat) => cat.id === categoryId));
  const currentFolder = getFolderForCategory(categoryId);
  state.settingsEditor = { type: "move-category", id: categoryId };
  $("#moveCategoryTitle").textContent = `Mover ${category.name}`;
  $("#moveCategoryText").textContent = `Selecciona donde quieres ubicar la subcategoria "${category.name}".`;
  $("#moveCategoryTarget").innerHTML = getMainCategoryDefinitions().map((group) => `
    <option value="group:${group.id}" ${!currentFolder && group.id === currentGroup?.id ? "selected" : ""}>${group.name} (directo)</option>
    ${getSubcategoryFolders(group.id).map((folder) => `<option value="folder:${folder.id}" ${folder.id === currentFolder?.id ? "selected" : ""}>↳ ${folder.name}</option>`).join("")}
  `).join("");
  $("#moveCategoryDialog").showModal();
}

function saveMovedCategory() {
  const categoryId = state.settingsEditor.id;
  const target = $("#moveCategoryTarget").value;
  if (!categoryId || !target) return;
  state.data.settings ??= {};
  state.data.settings.categoryGroups ??= {};
  removeCategoryFromOrganization(categoryId);
  if (target.startsWith("folder:")) {
    const folder = getSubcategoryFolders().find((item) => item.id === target.slice(7));
    if (!folder) return;
    folder.categoryIds.push(categoryId);
    state.data.settings.categoryGroups[categoryId] = folder.parentId;
  } else {
    const targetGroup = target.slice(6);
    state.data.settings.categoryGroups[categoryId] = targetGroup;
    ensureOrderEntry(targetGroup, `category:${categoryId}`);
  }
  $("#moveCategoryDialog").close();
  markSettingsDirty();
  renderAll();
}

function openDeductionEditor(id = null) {
  const item = id ? state.data.settings.dailyDeductions.find((d) => d.id === id) : { id: uid(), name: "", amount: 0 };
  state.settingsEditor = { type: "deduction", id: item.id };
  $("#deductionEditorTitle").textContent = id ? "Editar gasto fijo" : "Nuevo gasto fijo";
  $("#deductionEditorName").value = item.name;
  $("#deductionEditorAmount").value = item.amount;
  $("#deductionEditorDialog").showModal();
}

function saveDeductionEditor() {
  const name = $("#deductionEditorName").value.trim();
  const amount = Number($("#deductionEditorAmount").value || 0);
  if (!name) return alert("Ingresa el nombre.");
  const id = state.settingsEditor.id || uid();
  const next = { id, name, amount };
  const index = state.data.settings.dailyDeductions.findIndex((d) => d.id === id);
  if (index >= 0) state.data.settings.dailyDeductions[index] = next;
  else state.data.settings.dailyDeductions.push(next);
  $("#deductionEditorDialog").close();
  markSettingsDirty();
  renderSettings();
}

function openAddonEditor(id = null) {
  const item = id ? state.data.addOns.find((a) => a.id === id) : { id: uid(), name: "", price: 1000 };
  state.settingsEditor = { type: "addon", id: item.id };
  $("#addonEditorTitle").textContent = id ? "Editar agregado" : "Nuevo agregado";
  $("#addonEditorName").value = item.name;
  $("#addonEditorPrice").value = item.price;
  $("#addonEditorDialog").showModal();
}

function saveAddonEditor() {
  const name = $("#addonEditorName").value.trim();
  const price = Number($("#addonEditorPrice").value || 0);
  if (!name) return alert("Ingresa el nombre.");
  const id = state.settingsEditor.id || uid();
  const next = { id, name, price };
  const index = state.data.addOns.findIndex((a) => a.id === id);
  if (index >= 0) state.data.addOns[index] = next;
  else state.data.addOns.push(next);
  $("#addonEditorDialog").close();
  markSettingsDirty();
  renderSettings();
}

function openMeatEditor(id = null) {
  const item = id ? (state.data.meats || []).find((meat) => meat.id === id) : { id: uid(), name: "" };
  state.settingsEditor = { type: "meat", id: item.id };
  $("#meatEditorTitle").textContent = id ? "Editar carne" : "Nueva carne";
  $("#meatEditorName").value = item.name || "";
  $("#meatEditorDialog").showModal();
}

function saveMeatEditor() {
  const name = $("#meatEditorName").value.trim();
  if (!name) return alert("Ingresa el nombre de la carne.");
  const duplicate = (state.data.meats || []).some((item) => item.id !== state.settingsEditor.id && item.name.toLowerCase() === name.toLowerCase());
  if (duplicate) return alert("Esa carne ya existe.");
  const id = state.settingsEditor.id || uid();
  const next = { id, name };
  const index = (state.data.meats || []).findIndex((item) => item.id === id);
  if (index >= 0) state.data.meats[index] = next;
  else state.data.meats.push(next);
  $("#meatEditorDialog").close();
  markSettingsDirty();
  renderSettings();
}

function openProductEditor(categoryId = null, itemId = null) {
  const category = state.data.categories.find((cat) => cat.id === categoryId) || state.data.categories[0];
  const item = itemId ? category.items.find((p) => p.id === itemId) : { id: slug(`producto-${Date.now()}`), name: "", price: 0, baseIngredients: [], components: [] };
  state.settingsEditor = { type: "product", id: item.id, categoryId: category.id };
  $("#productEditorTitle").textContent = itemId ? "Editar producto" : "Nuevo producto";
  $("#productEditorCategory").innerHTML = categoryOptionsGrouped(category.id);
  $("#productEditorName").value = item.name;
  $("#productEditorPrice").value = item.price || 0;
  $("#productEditorDescription").value = (item.baseIngredients || []).join(", ");

  // Populate new inputs
  $("#productEditorRequiresMayo").checked = !!item.requiresMayoChoice;
  $("#productEditorAllowsAddons").checked = !!item.allowsAddons;
  $("#productEditorAllowsMeatAddon").checked = !!item.allowsMeatAddon;
  $("#productEditorFreeAddonsCount").value = item.freeBaseAddOnCount || 0;
  $("#productEditorCustomAddonPrice").value = item.customAddonPrice || "";
  $("#productEditorCustomMeatPrice").value = item.customMeatPrice || "";

  // Update custom price fields visibility
  const showPrices = !!(item.allowsAddons || item.allowsMeatAddon);
  $("#addonPricesFields").classList.toggle("hidden-field", !showPrices);

  $("#productEditorDialog").showModal();
  renderPromoBuilder(item);
}

function renderPromoBuilder(item = null) {
  const isPromo = $("#productEditorCategory").value === "promociones";
  $("#promoBuilder").classList.toggle("hidden-field", !isPromo);
  if (!isPromo) return;
  const selectedComponents = item?.components || [];
  const counts = selectedComponents.reduce((acc, component) => {
    const key = component.productId || findProductByComponentName(component.name)?.item?.id || component.name;
    acc[key] = (acc[key] || 0) + Number(component.quantity || 1);
    return acc;
  }, {});
  $("#promoProductSearch").value = "";
  $("#promoProductPicker").innerHTML = getCatalogGroups().filter((group) => group.id !== "promociones").map((group) => `
    <section class="promo-picker-group">
      <h3>${group.name}</h3>
      ${group.categories.map((cat) => `
        <details class="promo-picker-category" open>
          <summary><strong>${cat.name}</strong><span>${cat.items.length} productos</span></summary>
          <div class="promo-picker-products">
          ${cat.items.map((product) => `
            <div class="promo-picker-row" data-promo-search="${`${cat.name} ${product.name}`.toLowerCase()}">
              <span><strong>${product.name}</strong><small>${fmtMoney(product.price)}</small></span>
              <div class="promo-quantity-stepper">
                <button type="button" class="ghost small" data-promo-step="-1" aria-label="Quitar uno">−</button>
                <input type="number" min="0" step="1" value="${counts[product.id] || 0}" data-promo-product="${product.id}" aria-label="Cantidad de ${product.name}">
                <button type="button" class="primary small" data-promo-step="1" aria-label="Agregar uno">+</button>
              </div>
            </div>
          `).join("")}
          </div>
        </details>
      `).join("")}
    </section>
  `).join("");
  $$("#promoProductPicker input").forEach((input) => input.addEventListener("input", updatePromoNormalTotal));
  $$("#promoProductPicker [data-promo-step]").forEach((button) => button.addEventListener("click", () => {
    const input = button.closest(".promo-quantity-stepper").querySelector("input");
    input.value = String(Math.max(0, Number(input.value || 0) + Number(button.dataset.promoStep)));
    updatePromoNormalTotal();
  }));
  updatePromoNormalTotal();
}

function updatePromoNormalTotal() {
  const selected = collectPromoProducts();
  const total = selected.reduce((sum, row) => sum + row.product.price * row.quantity, 0);
  $("#promoNormalTotal").textContent = `Total normal: ${fmtMoney(total)}`;
  $("#promoSelectedSummary").innerHTML = selected.length ? `
    <strong>Incluye actualmente</strong>
    ${selected.map(({ cat, product, quantity }) => `<span><b>${quantity} x ${promotionComponentLabel({ productId: product.id, productName: product.name, categoryName: cat.name })}</b><small>${fmtMoney(product.price * quantity)}</small></span>`).join("")}
  ` : `<span class="promo-empty-selection">Todavia no agregas productos a la promocion.</span>`;
}

function filterPromoProductPicker() {
  const query = $("#promoProductSearch").value.trim().toLowerCase();
  $$("#promoProductPicker .promo-picker-row").forEach((row) => {
    row.classList.toggle("hidden-field", !!query && !row.dataset.promoSearch.includes(query));
  });
  $$("#promoProductPicker .promo-picker-category").forEach((category) => {
    const hasVisible = $$(".promo-picker-row", category).some((row) => !row.classList.contains("hidden-field"));
    category.classList.toggle("hidden-field", !hasVisible);
    if (query && hasVisible) category.open = true;
  });
  $$("#promoProductPicker .promo-picker-group").forEach((group) => {
    group.classList.toggle("hidden-field", !$$(".promo-picker-category", group).some((category) => !category.classList.contains("hidden-field")));
  });
}

function collectPromoProducts() {
  const allProducts = state.data.categories.flatMap((cat) => cat.items.map((product) => ({ cat, product })));
  return $$("#promoProductPicker [data-promo-product]").map((input) => {
    const match = allProducts.find((row) => row.product.id === input.dataset.promoProduct);
    return match ? { ...match, quantity: Number(input.value || 0) } : null;
  }).filter((row) => row && row.quantity > 0);
}

function findProductByComponentName(name) {
  return state.data.categories.flatMap((cat) => cat.items.map((item) => ({ cat, item }))).find(({ item }) => name.toLowerCase().includes(item.name.toLowerCase()));
}

function saveProductEditor() {
  const name = $("#productEditorName").value.trim();
  const categoryId = $("#productEditorCategory").value;
  const price = Number($("#productEditorPrice").value || 0);
  const baseIngredients = parseIngredients($("#productEditorDescription").value);
  if (!name) return alert("Ingresa el nombre del producto.");
  const id = state.settingsEditor.id || slug(`${name}-${Date.now()}`);
  const originalCategory = state.data.categories.find((cat) => cat.id === state.settingsEditor.categoryId);
  const existing = originalCategory?.items.find((item) => item.id === id) || {};
  const item = {
    ...existing,
    id,
    name,
    price,
    baseIngredients,
    requiresMayoChoice: $("#productEditorRequiresMayo").checked,
    allowsAddons: $("#productEditorAllowsAddons").checked,
    allowsMeatAddon: $("#productEditorAllowsMeatAddon").checked,
    freeBaseAddOnCount: Number($("#productEditorFreeAddonsCount").value || 0),
    customAddonPrice: $("#productEditorCustomAddonPrice").value ? Number($("#productEditorCustomAddonPrice").value) : null,
    customMeatPrice: $("#productEditorCustomMeatPrice").value ? Number($("#productEditorCustomMeatPrice").value) : null
  };
  if (categoryId === "promociones") {
    const selected = collectPromoProducts();
    if (!selected.length) return alert("Selecciona productos para la promocion.");
    item.components = selected.flatMap(({ cat, product, quantity }) => Array.from({ length: quantity }, (_, index) => ({
      productId: product.id,
      productName: product.name,
      categoryName: cat.name,
      name: quantity > 1 ? `${product.name} ${index + 1}` : product.name,
      baseIngredients: product.baseIngredients || [],
      requiresMeatChoice: !!product.requiresMeatChoice,
      requiresMayoChoice: !!product.requiresMayoChoice,
      freeBaseAddOnCount: Number(product.freeBaseAddOnCount || 0),
      allowsAddons: product.allowsAddons !== false,
      allowsMeatAddon: !!product.allowsMeatAddon,
      customAddonPrice: product.customAddonPrice,
      customMeatPrice: product.customMeatPrice,
      components: product.components || []
    })));
    item.baseIngredients = [];
  } else {
    delete item.components;
  }
  state.data.categories.forEach((cat) => { cat.items = cat.items.filter((p) => p.id !== id); });
  state.data.categories.find((cat) => cat.id === categoryId).items.push(item);
  $("#productEditorDialog").close();
  markSettingsDirty();
  renderAll();
}

function parseIngredients(text) {
  return text.split(",").map((part) => part.replace(/\.$/, "").trim()).filter(Boolean);
}

async function saveAllSettings() {
  state.data.settings.addedIngredientPrice = state.data.addOns[0]?.price || state.data.settings.addedIngredientPrice;
  const button = $("#saveAllSettingsBtn");
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Guardando...";
  try {
    await persistData(true);
    state.data = await api("settings.php");
    migrateCatalogRules(state.data);
    setDbConnected(true);
    renderAll();
    alert("Ajustes guardados completos.");
  } catch (error) {
    alert(`No se pudieron guardar los ajustes.\n\n${error.message}\n\nLos cambios siguen visibles para que puedas reintentar.`);
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

async function persistData(wait = false) {
  const promise = api("settings.php", { method: "POST", body: state.data });
  if (wait) await promise;
}

function confirmAction(title, text, action) {
  $("#confirmTitle").textContent = title;
  $("#confirmText").textContent = text;
  $("#confirmAcceptBtn").onclick = async (event) => {
    event.preventDefault();
    $("#confirmDialog").close();
    await action();
  };
  $("#confirmDialog").showModal();
}

boot();
