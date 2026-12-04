// Official tracking portals/forms checked 2026-12-04; evidence and limits:
// docs/shipment-tracking.md. Keep guide identifiers as strings (leading zeros).
export const shipmentCarriers = Object.freeze([
  { code: "coordinadora", name: "Coordinadora", trackingUrl: "https://coordinadora.com/rastreo/rastreo-de-guia/", guidePattern: "[0-9]{11}", guideMaxLength: 11, guideHint: "La guía de Coordinadora debe tener exactamente 11 dígitos.", directTracking: "coordinadora" },
  { code: "interrapidisimo", name: "Inter Rapidísimo", trackingUrl: "https://siguetuenvio.interrapidisimo.com/", guidePattern: "[0-9]+", guideHint: "Ingresa una sola guía de Inter Rapidísimo, únicamente con números.", directTracking: "interrapidisimo" },
  { code: "servientrega", name: "Servientrega", trackingUrl: "https://www.servientrega.com/wps/portal/rastreo-envio", guidePattern: "[0-9]{1,15}", guideMaxLength: 15, guideHint: "Ingresa una sola guía de Servientrega: únicamente números, hasta 15 dígitos." },
  { code: "envia", name: "Envía", trackingUrl: "https://envia.co/rastreo/", guidePattern: "[0-9]{12}", guideMaxLength: 12, guideHint: "La guía de Envía debe tener exactamente 12 dígitos.", directTracking: "envia" },
  { code: "tcc", name: "TCC", trackingUrl: "https://tcc.com.co/rastreo/", guideHint: "Copia la guía o remesa de TCC tal como aparece en el comprobante." },
  { code: "deprisa", name: "Deprisa", trackingUrl: "https://www.deprisa.com/es/rastrea", guidePattern: "[A-Za-z0-9]+", guideHint: "Ingresa una sola guía de Deprisa, con letras y números, sin espacios ni separadores." },
  { code: "own_delivery", name: "Domicilio propio" },
  { code: "other", name: "Otra transportadora" },
]);

export function shipmentTrackingUrl(order) {
  return shipmentTrackingInfo(order).url;
}

export function shipmentGuideError(code, guide) {
  const carrier = shipmentCarriers.find((item) => item.code === code);
  if (typeof guide !== "string" || guide.length > 100 || /[\u0000-\u001f\u007f]/.test(guide)) return "Número de guía inválido.";
  if (carrier?.guidePattern && !new RegExp(`^(?:${carrier.guidePattern})$`).test(guide)) return carrier.guideHint;
  if (code === "servientrega" && !/[1-9]/.test(guide)) return carrier.guideHint;
  return "";
}

export function shipmentTrackingInfo(order) {
  const carrier = shipmentCarriers.find((item) => item.code === order.shipment_carrier);
  const guide = typeof order.shipment_tracking_number === "string" ? order.shipment_tracking_number.trim() : "";
  if (!guide || !carrier?.trackingUrl) return { url: "", manual: false, instruction: "" };
  // Old identifiers remain visible; do not manufacture a direct URL if invalid.
  if (!shipmentGuideError(carrier.code, guide)) {
    let url;
    if (carrier.directTracking === "coordinadora") url = `https://rastreo.coordinadora.com/?guia=${encodeURIComponent(guide)}`;
    if (carrier.directTracking === "interrapidisimo") url = `https://siguetuenvio.interrapidisimo.com/${encodeURIComponent(guide)}`;
    if (carrier.directTracking === "envia") url = `https://envia.co/rastreo/?guia=${encodeURIComponent(guide)}`;
    if (url) return { url, manual: false, instruction: "" };
  }
  return { url: carrier.trackingUrl, manual: true, instruction: "Ingresa el número de guía indicado arriba en el portal oficial." };
}

export function shipmentCarrierName(order) {
  const carrier = shipmentCarriers.find((item) => item.code === order.shipment_carrier);
  return carrier?.code === "other" ? order.shipment_carrier_name || carrier.name : carrier?.name || "";
}

export function validateShipment(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Indica los datos del despacho.");
  const carrier = shipmentCarriers.find((item) => item.code === input.carrier);
  if (!carrier) throw new TypeError("Selecciona una transportadora válida.");
  const text = (value, max, label) => {
    if (value == null) return "";
    if (typeof value !== "string" || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) throw new TypeError(`${label} inválido.`);
    return value.trim();
  };
  const name = carrier.code === "other" ? text(input.name, 100, "Nombre de transportadora") : "";
  const guide = text(input.trackingNumber, 100, "Número de guía");
  if (carrier.code === "other" && name.length < 2) throw new TypeError("Indica el nombre de la otra transportadora.");
  if (carrier.code !== "own_delivery" && !guide) throw new TypeError("El número de guía es obligatorio para esta transportadora.");
  if (guide) {
    const error = shipmentGuideError(carrier.code, guide);
    if (error) throw new TypeError(error);
  }
  return { shipment_carrier: carrier.code, shipment_carrier_name: name || null, shipment_tracking_number: guide || null };
}

export function shipmentSnapshot(order) {
  return { carrier: order.shipment_carrier || null, name: order.shipment_carrier_name || null, trackingNumber: order.shipment_tracking_number || null };
}
