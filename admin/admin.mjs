import { shipmentCarriers, shipmentTrackingInfo, shipmentGuideError, shipmentCarrierName } from "/lib/shipment.mjs";
import { inputDay, shippingText, attachCalendar } from "/admin/order-tools.mjs";

const $ = (selector) => document.querySelector(selector);
const loginView = $("#login-view");
const ordersView = $("#orders-view");
const list = $("#orders-list");
const detail = $("#order-detail");
const logout = $("#logout");
let selectedId = null;
let detailRequest = 0;
let listRequest = 0;
let currentPage = 1;
let pageCount = 1;
let searchTimer;
const desktopLayout = window.matchMedia("(min-width: 900px)");

function placeDetail() {
  const card = [...list.querySelectorAll(".order-card")].find((item) => item.dataset.id === selectedId);
  if (!desktopLayout.matches && card) card.after(detail);
  else $(".orders-layout").append(detail);
  detail.hidden = !desktopLayout.matches && !selectedId;
}

function closeDetail() {
  selectedId = null;
  detailRequest += 1;
  detail.replaceChildren(node("p", "Selecciona un pedido para consultar todos sus datos.", "empty-detail"));
  list.querySelectorAll(".order-card").forEach((card) => {
    card.setAttribute("aria-current", "false");
    card.setAttribute("aria-expanded", "false");
  });
  placeDetail();
}
desktopLayout.addEventListener("change", placeDetail);

const labels = {
  awaiting_payment: "Esperando pago", ready_to_prepare: "Pedido confirmado",
  preparing: "Preparando pedido", dispatched: "Despachado",
  delivered: "Entregado", cancelled: "Cancelado",
};
const normalFulfillmentStatuses = ["ready_to_prepare", "preparing", "dispatched", "delivered"];
const notificationLabels = {
  email: "Correo administrativo",
  customer_email: "Correo al cliente",
  whatsapp: "WhatsApp administrativo",
};
const notificationStatusLabels = { pending: "Pendiente", processing: "Procesando", sent: "Enviado al proveedor", failed: "Error de envío" };
const paymentLabels = { pending: "Pago pendiente", approved: "Pago aprobado", declined: "Pago rechazado", voided: "Pago anulado", error: "Error de pago" };
const notificationTypeLabels = { payment_approved: "Pago aprobado", customer_order_confirmed: "Confirmación", customer_preparing: "Preparación", customer_dispatched: "Despacho", customer_delivered: "Entrega", customer_cancelled: "Cancelación" };
const money = (cents) => new Intl.NumberFormat("es-CO", { style:"currency", currency:"COP", maximumFractionDigits:0 }).format(Number(cents) / 100);
const date = (value) => value ? new Intl.DateTimeFormat("es-CO", { timeZone:"America/Bogota", dateStyle:"medium", timeStyle:"short" }).format(new Date(value)) : "—";

async function api(url, options = {}) {
  const response = await fetch(url, { ...options, headers:{ "Content-Type":"application/json", ...options.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || "Error de comunicación."), { status:response.status });
  return body;
}
const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
};

function showAuthenticated(authenticated) {
  loginView.hidden = authenticated;
  ordersView.hidden = !authenticated;
  logout.hidden = !authenticated;
  const navigation = $("#admin-navigation");
  if (navigation) navigation.hidden = !authenticated;
  for (const name of ["sales", "clients", "products"]) { const view = $(`#${name}-view`); if (view) view.hidden = true; }
  document.querySelectorAll("[data-admin-view]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.adminView === "orders")));
}

async function loadOrders() {
  clearTimeout(searchTimer);
  const request = ++listRequest;
  $("#orders-message").textContent = "Consultando pedidos…";
  $("#previous-page").disabled = $("#next-page").disabled = true;
  try {
    const status = $("#status-filter").value;
    const from = inputDay($("#date-from").value), to = inputDay($("#date-to").value);
    if (from && to && from > to) throw new TypeError("Desde no puede ser posterior a Hasta.");
    const params = new URLSearchParams({ status, q:$("#order-search").value, from, to, page:String(currentPage), pageSize:$("#page-size").value });
    const { orders, total, page, pages } = await api(`/api/admin/orders?${params}`);
    if (request !== listRequest) return;
    currentPage = page; pageCount = pages;
    if (detail.parentElement === list) $(".orders-layout").append(detail);
    list.replaceChildren();
    if (!orders.length) list.append(node("p", "No hay pedidos con este filtro."));
    for (const order of orders) {
      const button = node("button", null, "order-card");
      button.type = "button";
      button.dataset.id = order.id;
      button.setAttribute("aria-current", order.id === selectedId ? "true" : "false");
      button.setAttribute("aria-expanded", order.id === selectedId ? "true" : "false");
      button.setAttribute("aria-controls", "order-detail");
      button.append(node("strong", order.reference), node("span", order.customer_name));
      const badge = node("span", labels[order.fulfillment_status] || order.fulfillment_status, `badge badge--${order.fulfillment_status}`);
      const summary = node("small");
      summary.append(node("span", money(order.total_in_cents)), node("span", date(order.created_at)));
      button.append(badge, summary);
      button.addEventListener("click", () => selectedId === order.id ? closeDetail() : loadDetail(order.id));
      list.append(button);
    }
    if (selectedId && !orders.some((order) => order.id === selectedId)) closeDetail();
    placeDetail();
    $("#orders-message").textContent = `${total} resultado${total === 1 ? "" : "s"}${total ? ` · Mostrando ${(page - 1) * Number($("#page-size").value) + 1}–${(page - 1) * Number($("#page-size").value) + orders.length}` : ""}.`;
    $("#page-summary").textContent = `Página ${page} de ${pages}`;
    $("#previous-page").disabled = page <= 1;
    $("#next-page").disabled = page >= pages;
  } catch (error) {
    if (request !== listRequest) return;
    if (error.status === 401) return showAuthenticated(false);
    $("#orders-message").textContent = error.message;
  }
}

function addField(container, label, value) {
  const field = node("p");
  field.append(node("strong", `${label}: `), document.createTextNode(value || "—"));
  container.append(field);
}

async function loadDetail(id) {
  selectedId = id;
  const request = ++detailRequest;
  detail.replaceChildren(node("p", "Consultando detalle…"));
  document.querySelectorAll(".order-card").forEach((card) => {
    card.setAttribute("aria-current", card.dataset.id === id ? "true" : "false");
    card.setAttribute("aria-expanded", card.dataset.id === id ? "true" : "false");
  });
  placeDetail();
  try {
    const { order } = await api(`/api/admin/order?id=${encodeURIComponent(id)}`);
    if (request !== detailRequest || selectedId !== id) return;
    const heading = node("div", null, "detail-heading");
    const close = node("button", "Cerrar", "secondary detail-close");
    close.type = "button";
    close.setAttribute("aria-label", "Cerrar detalle del pedido");
    close.addEventListener("click", closeDetail);
    heading.append(node("h2", order.reference), close);
    const badges = node("div", null, "status-badges");
    badges.append(node("span", labels[order.fulfillment_status] || order.fulfillment_status, `badge badge--${order.fulfillment_status}`), node("span", paymentLabels[order.payment_status] || order.payment_status, `badge badge--payment-${order.payment_status}`));
    const created = node("p", `Creado: ${date(order.created_at)}`, "detail-date");
    detail.replaceChildren(heading, badges, created);
    const documents = node("div", null, "document-actions");
    for (const [action, label] of [["download", "Descargar remisión PDF"], ["print", "Imprimir remisión"]]) {
      const button = node("button", null, "secondary"); button.type = "button"; button.disabled = order.payment_status !== "approved";
      const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      icon.setAttribute("viewBox", "0 0 24 24"); icon.setAttribute("aria-hidden", "true");
      const path = document.createElementNS(icon.namespaceURI, "path");
      path.setAttribute("d", action === "print" ? "M6 8V3h12v5M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1" : "M14 3H5v18h14V8zM14 3v6h5M8 13h8M8 17h6");
      icon.append(path); button.append(icon, node("span", label));
      button.addEventListener("click", () => window.dispatchEvent(new CustomEvent("nutoria:remission", { detail:{id, action, button} })));
      documents.append(button);
    }
    if (order.payment_status !== "approved") documents.append(node("small", "Disponible cuando el pago esté aprobado."));
    const documentMessage = node("p", "", "message"); documentMessage.id = "remission-message"; documentMessage.setAttribute("role", "status");
    detail.append(documents, documentMessage);
    const grid = node("div", null, "detail-grid");
    addField(grid, "Nombre completo", order.customer_name);
    addField(grid, "Documento", order.document_number || "No registrado");
    addField(grid, "Teléfono", order.customer_phone);
    addField(grid, "Correo electrónico", order.customer_email);
    const address = node("p", null, "address-field");
    address.append(node("strong", "Dirección de envío: "), document.createTextNode(order.shipping_address || "—"));
    if (order.shipping_address_detail) address.append(document.createTextNode(" · "), node("span", order.shipping_address_detail, "address-complement"));
    grid.append(address);
    addField(grid, "Departamento", order.shipping_region);
    addField(grid, "Ciudad", order.shipping_city);
    const itemsTitle = node("h3", "Productos");
    const items = node("table", null, "purchased-products");
    const caption = node("caption", "Productos comprados");
    const columns = node("colgroup");
    for (let index = 0; index < 4; index += 1) columns.append(node("col"));
    const head = node("thead");
    const header = node("tr");
    for (const label of ["Producto", "Presentación", "Cant.", "Subtotal"]) {
      const cell = node("th", label);
      cell.setAttribute("scope", "col");
      header.append(cell);
    }
    head.append(header);
    const body = node("tbody");
    order.items.forEach((item) => {
      const row = node("tr");
      row.append(node("td", item.product_name), node("td", item.presentation || "—"), node("td", String(item.quantity)), node("td", money(item.line_total_in_cents)));
      body.append(row);
    });
    items.append(caption, columns, head, body);
    const totals = node("table", null, "totals");
    for (const [label, value] of [["Subtotal", order.subtotal_in_cents], ["Envío", order.shipping_in_cents], ["Total", order.total_in_cents]]) {
      const row = totals.insertRow(); row.append(node("th", label), node("td", money(value)));
    }
    detail.append(itemsTitle, items, totals);
    const copy = node("button", "Copiar datos de envío", "secondary copy-shipping");
    copy.type = "button";
    const copied = node("p", "", "message copy-message"); copied.setAttribute("role", "status");
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(shippingText(order)); copied.textContent = "Datos de envío copiados"; }
      catch { copied.textContent = "No se pudieron copiar los datos. Revisa el permiso del portapapeles e inténtalo de nuevo."; }
    });
    detail.append(node("h3", "Cliente y envío"), grid, copy, copied);
    const notificationsPanel = node("details", null, "detail-disclosure");
    notificationsPanel.append(node("summary", "Notificaciones"));
    if (!order.notifications.length) notificationsPanel.append(node("p", "Aún no hay notificaciones asociadas."));
    order.notifications.forEach((notification) => {
      const item = node("div", null, "notification");
      item.append(node("strong", notificationTypeLabels[notification.notification_type] || notification.notification_type), node("span", notificationLabels[notification.channel] || notification.channel), node("span", notificationStatusLabels[notification.status] || notification.status, `badge badge--notification-${notification.status}`));
      if (notification.sent_at) item.append(node("span", ` — ${date(notification.sent_at)}`));
      if (notification.last_error) item.append(node("p", notification.last_error, "error"));
      notificationsPanel.append(item);
    });
    if (order.notifications.some((item) => ["pending", "failed"].includes(item.status) && item.attempts < 5)) {
      const retry = node("button", "Enviar o reintentar notificaciones", "secondary");
      retry.addEventListener("click", async () => {
        retry.disabled = true;
        try { await api("/api/admin/notifications", { method:"POST", body:JSON.stringify({ id }) }); if (selectedId === id) await loadDetail(id); }
        catch (error) { alert(error.message); retry.disabled = false; }
      });
      notificationsPanel.append(retry);
    }
    const form = node("form", null, "status-form");
    const statusLabel = node("label", "Estado del pedido");
    const select = node("select"); select.name = "status";
    if (!normalFulfillmentStatuses.includes(order.fulfillment_status)) {
      const placeholder = node("option", labels[order.fulfillment_status] || "Selecciona un estado");
      placeholder.value = ""; placeholder.selected = true; placeholder.disabled = true;
      select.append(placeholder);
    }
    normalFulfillmentStatuses.forEach((value) => {
      const option=node("option",labels[value]); option.value=value;
      option.selected=value===order.fulfillment_status; select.append(option);
    });
    statusLabel.append(select);
    const shipmentFields = node("fieldset", null, "shipment-fields");
    shipmentFields.append(node("legend", "Datos del despacho"));
    const carrierLabel = node("label", "Transportadora");
    const carrier = node("select"); carrier.name = "carrier";
    const emptyCarrier = node("option", "Selecciona una transportadora"); emptyCarrier.value = ""; carrier.append(emptyCarrier);
    for (const item of shipmentCarriers) {
      const option = node("option", item.name); option.value = item.code; carrier.append(option);
    }
    carrier.value = order.shipment_carrier || ""; carrierLabel.append(carrier);
    const otherLabel = node("label", "Nombre de la transportadora");
    const other = node("input"); other.name = "carrierName"; other.maxLength = 100; other.value = order.shipment_carrier_name || ""; otherLabel.append(other);
    const guideLabel = node("label", "Número de guía");
    const guide = node("input"); guide.name = "trackingNumber"; guide.maxLength = 100; guide.value = order.shipment_tracking_number || ""; guideLabel.append(guide);
    const shipmentDate = node("p", order.dispatched_at ? `Fecha de despacho: ${date(order.dispatched_at)}` : "Fecha de despacho: se registra automáticamente al guardar.", "detail-date");
    const tracking = node("a", "Abrir rastreo oficial"); tracking.target = "_blank"; tracking.rel = "noopener noreferrer";
    const guideHint = node("p", "", "shipment-hint");
    const trackingInstruction = node("p", "", "shipment-hint");
    guide.setAttribute("aria-describedby", "shipment-guide-hint"); guideHint.id = "shipment-guide-hint";
    let shipmentDirty = false;
    const syncShipmentFields = () => {
      const enabled = select.value === "dispatched" || (select.value === "delivered" && order.fulfillment_status === "delivered");
      shipmentFields.hidden = !enabled;
      const required = enabled && (order.fulfillment_status !== select.value || shipmentDirty);
      carrier.disabled = !enabled; carrier.required = required;
      otherLabel.hidden = carrier.value !== "other"; other.disabled = !enabled || otherLabel.hidden; other.required = required && !other.disabled;
      guide.disabled = !enabled; guide.required = required && carrier.value !== "own_delivery";
      const carrierInfo = shipmentCarriers.find((item) => item.code === carrier.value);
      guide.pattern = required ? carrierInfo?.guidePattern || ".*" : ".*";
      // Do not truncate old guide values. The native control and server validate edits.
      guide.maxLength = 100;
      guide.inputMode = carrierInfo?.guidePattern?.startsWith("[0-9]") ? "numeric" : "text";
      guideHint.textContent = carrierInfo?.guideHint || (carrier.value === "own_delivery" ? "Número de guía opcional para domicilio propio." : "");
      guideHint.hidden = !guideHint.textContent;
      const info = shipmentTrackingInfo({ shipment_carrier: carrier.value, shipment_tracking_number: guide.value });
      tracking.href = info.url; tracking.hidden = !info.url;
      trackingInstruction.textContent = info.instruction; trackingInstruction.hidden = !info.instruction;
    };
    select.addEventListener("change", syncShipmentFields);
    for (const input of [carrier, other, guide]) input.addEventListener(input === carrier ? "change" : "input", () => { shipmentDirty = true; syncShipmentFields(); });
    shipmentFields.append(carrierLabel, otherLabel, guideLabel, guideHint, shipmentDate, tracking, trackingInstruction,
      node("p", "Puedes corregir estos datos sin cambiar el estado. Guardarlos no reenvía el correo de despacho.", "shipment-hint"));
    syncShipmentFields();
    const notesLabel = node("label", "Notas internas");
    const notes = node("textarea"); notes.name="notes"; notes.rows=2; notes.maxLength=500; notes.value=order.fulfillment_notes || ""; notesLabel.append(notes);
    const save = node("button", "Guardar estado"); save.type="submit";
    const message = node("p", "", "message");
    form.append(statusLabel, shipmentFields, notesLabel, save, message);
    form.addEventListener("submit", async (event) => {
      event.preventDefault(); save.disabled=true; message.textContent="Guardando…";
      const payload = { id, status:select.value, notes:notes.value };
      if (!shipmentFields.hidden && (shipmentDirty || (select.value === "dispatched" && order.fulfillment_status !== "dispatched"))) {
        const guideError = guide.value.trim() ? shipmentGuideError(carrier.value, guide.value.trim()) : "";
        if (guideError) { message.textContent = guideError; save.disabled = false; guide.focus(); return; }
        payload.shipment = { carrier:carrier.value, name:other.value, trackingNumber:guide.value };
      }
      try { await api(`/api/admin/order?id=${encodeURIComponent(id)}`, { method:"PATCH", body:JSON.stringify(payload) }); message.textContent="Estado actualizado."; await loadOrders(); if (selectedId === id) await loadDetail(id); }
      catch (error) { message.textContent=error.message; save.disabled=false; }
    });
    detail.append(node("h3", "Gestión del pedido"), form);
    if (!["delivered", "cancelled"].includes(order.fulfillment_status)) {
      const cancelSection = node("details", null, "cancel-section");
      cancelSection.append(
        node("summary", "Cancelar pedido"),
        node("p", "Esta acción cambia el seguimiento, pero no genera un reembolso automático en Wompi."),
      );
      const cancelButton = node("button", "Cancelar pedido", "danger");
      cancelButton.type = "button";
      cancelButton.addEventListener("click", async () => {
        const reason = notes.value.trim();
        if (!reason) { message.textContent="Escribe primero el motivo en Notas internas."; notes.focus(); return; }
        if (!window.confirm("¿Confirmas la cancelación? Esta acción no reembolsa automaticamente el pago en Wompi.")) return;
        cancelButton.disabled = true; message.textContent="Cancelando pedido…";
        try {
          await api(`/api/admin/order?id=${encodeURIComponent(id)}`, {
            method:"PATCH", body:JSON.stringify({ id, status:"cancelled", notes:reason }),
          });
          await loadOrders(); if (selectedId === id) await loadDetail(id);
        } catch (error) { message.textContent=error.message; cancelButton.disabled=false; }
      });
      cancelSection.append(cancelButton);
      detail.append(cancelSection);
    }
    const historyPanel = node("details", null, "detail-disclosure");
    historyPanel.append(node("summary", "Historial de cambios"));
    if (!order.history?.length) historyPanel.append(node("p", "No hay cambios registrados."));
    for (const event of order.history || []) {
      const entry = node("div", null, "history-entry");
      entry.append(node("strong", labels[event.fulfillment_status] || event.fulfillment_status), node("small", `${date(event.created_at)} · ${event.changed_by || "system"}`));
      if (event.notes) entry.append(node("p", event.notes));
      if (event.shipment_change) {
        const describe = (snapshot) => {
          const data = { shipment_carrier:snapshot?.carrier, shipment_carrier_name:snapshot?.name };
          return `${shipmentCarrierName(data) || "Sin transportadora"} · Guía: ${snapshot?.trackingNumber || "No registrada"}`;
        };
        entry.append(node("p", `Despacho anterior: ${describe(event.shipment_change.before)}`), node("p", `Despacho guardado: ${describe(event.shipment_change.after)}`));
      }
      historyPanel.append(entry);
    }
    detail.append(historyPanel, notificationsPanel);
  } catch (error) { if (request === detailRequest && selectedId === id) detail.replaceChildren(node("p", error.message, "error")); }
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const message=$("#login-message"); message.textContent="Ingresando…";
  try { await api("/api/admin/session", { method:"POST", body:JSON.stringify({ password:$("#password").value }) }); $("#password").value=""; showAuthenticated(true); await loadOrders(); }
  catch (error) { message.textContent=error.message; }
});
logout.addEventListener("click", async () => { clearTimeout(searchTimer); listRequest += 1; await api("/api/admin/session", { method:"DELETE" }); closeDetail(); list.replaceChildren(); showAuthenticated(false); });
$("#refresh").addEventListener("click", loadOrders);
function filtersChanged(debounce = false) {
  clearTimeout(searchTimer); listRequest += 1; currentPage = 1;
  $("#previous-page").disabled = $("#next-page").disabled = true;
  if (debounce) searchTimer = setTimeout(loadOrders, 300);
  else loadOrders();
}
$("#order-search").addEventListener("input", () => filtersChanged(true));
for (const selector of ["#status-filter", "#date-from", "#date-to", "#page-size"]) $(selector).addEventListener("change", () => filtersChanged());
const closeCalendars = [...document.querySelectorAll("#orders-view .date-filter")].map(root => attachCalendar(root, () => filtersChanged()));
$("#clear-filters").addEventListener("click", () => {
  for (const selector of ["#order-search", "#status-filter", "#date-from", "#date-to"]) $(selector).value = "";
  closeCalendars.forEach(close => close()); filtersChanged();
});
$("#previous-page").addEventListener("click", () => { if(currentPage > 1){ currentPage -= 1; loadOrders(); } });
$("#next-page").addEventListener("click", () => { if(currentPage < pageCount){ currentPage += 1; loadOrders(); } });
window.addEventListener("nutoria:open-order", async event => {
  for (const selector of ["#status-filter", "#date-from", "#date-to"]) $(selector).value = "";
  $("#order-search").value = event.detail.reference; currentPage = 1; clearTimeout(searchTimer);
  await loadOrders(); await loadDetail(event.detail.id);
});
window.addEventListener("nutoria:session-expired", () => { listRequest += 1; closeDetail(); showAuthenticated(false); });
placeDetail();

try {
  const session = await api("/api/admin/session");
  showAuthenticated(session.authenticated);
  if (session.authenticated) await loadOrders();
  else if (!session.configured) $("#login-message").textContent="El panel aún no tiene sus variables de acceso configuradas.";
} catch { showAuthenticated(false); }
