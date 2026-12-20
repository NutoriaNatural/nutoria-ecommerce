import { createHash } from "node:crypto";
import { createOrder } from "../../lib/orders.mjs";
import { runtimeEnvironment } from '../../lib/runtime-environment.mjs';
import { sandboxBaseUrl, sandboxEnvironments } from '../../lib/wompi-preview.mjs';

const environmentValue = (...values) =>
  values.find((value) => typeof value === "string" && value.trim())?.trim();

const json = (response, status, body) => {
  response.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(body));
};

export function paymentReturnUrl(environment = process.env) {
  if (runtimeEnvironment(environment) === 'preview') {
    return `${sandboxBaseUrl(environment)}/?payment=return`;
  }
  return `${environment.APP_BASE_URL || "https://nutoria.com.co"}/?payment=return`;
}

export function createIntegritySignature(reference, amountInCents, currency, integritySecret) {
  return createHash("sha256")
    .update(`${reference}${amountInCents}${currency}${integritySecret.trim()}`, "utf8")
    .digest("hex");
}

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return json(response, 405, { error: "Método no permitido." });
  }

  const publicKey = environmentValue(process.env.WOMPI_PUBLIC_KEY, process.env.WOMPI_PUBLIC_KEY_PROD);
  const integritySecret = environmentValue(
    process.env.WOMPI_INTEGRITY_SECRET,
    process.env.WOMPI_INTEGRITY_SECRET_PROD,
    process.env.WOMPI_INTEGRITY_KEY,
  );
  if (!publicKey || !integritySecret) {
    return json(response, 503, { error: "El pago con Wompi aún no está configurado." });
  }

  if (runtimeEnvironment() === 'preview') {
    try {
      if (!Object.values(sandboxEnvironments()).every(value => value === 'test')) throw new Error('Sandbox incompleto');
      sandboxBaseUrl();
    } catch {
      return json(response, 503, { error: 'Wompi Sandbox requiere las tres llaves de pruebas y una URL de retorno Preview válida.' });
    }
  }

  try {
    const { order, customer } = await createOrder({
      requestedItems: request.body?.items,
      customerInput: request.body?.customer,
      idempotencyKey: request.headers["idempotency-key"],
    });
    const amountInCents = order.total * 100;
    const signature = createIntegritySignature(
      order.reference,
      amountInCents,
      order.currency,
      integritySecret,
    );
    return json(response, 200, {
      checkoutUrl: "https://checkout.wompi.co/p/",
      reference: order.reference,
      subtotal: order.subtotal,
      shipping: order.shipping,
      total: order.total,
      items: order.items,
      parameters: {
        "public-key": publicKey,
        currency: order.currency,
        "amount-in-cents": String(amountInCents),
        reference: order.reference,
        "signature:integrity": signature,
        "redirect-url": paymentReturnUrl(),
        "customer-data:email": customer.email,
        "customer-data:full-name": customer.name,
        "customer-data:phone-number": String(customer.phone).replace(/\D/g, ""),
        "customer-data:phone-number-prefix": "+57",
        "shipping-address:address-line-1": [customer.address, customer.addressDetail]
          .filter(Boolean)
          .join(", "),
        "shipping-address:country": "CO",
        "shipping-address:phone-number": String(customer.phone).replace(/\D/g, ""),
        "shipping-address:city": customer.city,
        "shipping-address:region": customer.region,
        "shipping-address:name": customer.name,
      },
    });
  } catch (error) {
    if (error.code === 'CATALOG_CHANGED') return json(response, 409, { error: error.message });
    if (error instanceof TypeError) return json(response, 400, { error: error.message });
    if (error.code === "IDEMPOTENCY_CONFLICT") return json(response, 409, { error: error.message });
    console.error("No fue posible crear el pedido.", { code: error.code });
    return json(response, 500, { error: "No fue posible crear el pedido antes del pago." });
  }
}
