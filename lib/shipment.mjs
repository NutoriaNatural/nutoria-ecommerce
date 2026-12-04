// Official public tracking portals; no guessed guide query parameters.
// Checked 2026-12-04. Unknown carriers never receive an unverified tracking link.
export const shipmentCarriers = Object.freeze([
  { code: "coordinadora", name: "Coordinadora", trackingUrl: "https://coordinadora.com/rastreo/rastreo-de-guia/" },
  { code: "interrapidisimo", name: "Inter Rapidísimo", trackingUrl: "https://siguetuenvio.interrapidisimo.com/" },
  { code: "servientrega", name: "Servientrega", trackingUrl: "https://www.servientrega.com/wps/portal/rastreo-envio" },
  { code: "envia", name: "Envía", trackingUrl: "https://envia.co/rastreo/" },
  { code: "tcc", name: "TCC", trackingUrl: "https://tcc.com.co/rastreo/" },
  { code: "deprisa", name: "Deprisa", trackingUrl: "https://www.deprisa.com/es/rastrea" },
  { code: "own_delivery", name: "Domicilio propio" },
  { code: "other", name: "Otra transportadora" },
]);

export function shipmentTrackingUrl(order) {
  if (!order.shipment_tracking_number) return "";
  return shipmentCarriers.find((carrier) => carrier.code === order.shipment_carrier)?.trackingUrl || "";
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
  return { shipment_carrier: carrier.code, shipment_carrier_name: name || null, shipment_tracking_number: guide || null };
}

export function shipmentSnapshot(order) {
  return { carrier: order.shipment_carrier || null, name: order.shipment_carrier_name || null, trackingNumber: order.shipment_tracking_number || null };
}
