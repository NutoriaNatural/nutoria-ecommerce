const statuses = ["awaiting_payment", "ready_to_prepare", "preparing", "dispatched", "delivered", "cancelled"];

export function validIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "") || value < "1900-01-01" || value > "9999-12-31") return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function orderFilters({ status = "", q = "", from = "", to = "" } = {}) {
  if (![status, q, from, to].every(v => typeof v === "string" || typeof v === "number")) throw new TypeError("Filtros inválidos.");
  if (status && !statuses.includes(status)) throw new TypeError("Estado inválido.");
  if (typeof q !== "string" || q.length > 200) throw new TypeError("La búsqueda admite hasta 200 caracteres.");
  if ((from && !validIsoDate(from)) || (to && !validIsoDate(to))) throw new TypeError("Fecha inválida. Utiliza DD/MM/AAAA.");
  if (from && to && from > to) throw new TypeError("Desde no puede ser posterior a Hasta.");
  const values = [], filters = [];
  const param = value => { values.push(value); return `$${values.length}`; };
  if (status) filters.push(`fulfillment_status = ${param(status)}`);
  if (q.trim()) {
    const search = param(`%${q.trim().replace(/[\\%_]/g, "\\$&")}%`);
    filters.push(`(${["customer_name", "document_number", "customer_phone", "customer_email", "reference"].map(column => `COALESCE(${column}, '') ILIKE ${search} ESCAPE E'\\\\'`).join(" OR ")})`);
  }
  if (from) filters.push(`created_at >= (${param(from)}::date::timestamp AT TIME ZONE 'America/Bogota')`);
  if (to) filters.push(`created_at < ((${param(to)}::date + 1)::timestamp AT TIME ZONE 'America/Bogota')`);
  return { values, where: filters.length ? `WHERE ${filters.join(" AND ")}` : "" };
}

export function ordersQuery({ page = "1", pageSize = "20", ...filters } = {}) {
  if (!/^[1-9]\d{0,5}$/.test(String(page))) throw new TypeError("Página inválida.");
  if (!["20", "50", "100"].includes(String(pageSize))) throw new TypeError("Selecciona 20, 50 o 100 pedidos por página.");
  const { values, where } = orderFilters(filters);
  const param = value => { values.push(value); return `$${values.length}`; };
  const size = `${param(Number(pageSize))}::integer`, requested = `${param(Number(page))}::integer`;
  return { values, text: `WITH filtered AS (
    SELECT id, reference, order_status, payment_status, fulfillment_status, customer_name,
           total_in_cents, currency, created_at, paid_at, dispatched_at, delivered_at
    FROM orders ${where}
  ), totals AS (SELECT count(*)::integer AS total FROM filtered),
  bounds AS (SELECT total, GREATEST(1, CEIL(total::numeric / ${size})::integer) AS pages FROM totals),
  pagination AS (SELECT total, pages, LEAST(${requested}, pages) AS page FROM bounds)
  SELECT total, pages, page, ${size} AS "pageSize",
    (SELECT COALESCE(json_agg(entries ORDER BY entries.created_at DESC, entries.id DESC), '[]'::json)
     FROM (SELECT * FROM filtered ORDER BY created_at DESC, id DESC
           LIMIT ${size} OFFSET (SELECT (page - 1) * ${size} FROM pagination)) entries) AS orders
  FROM pagination` };
}
