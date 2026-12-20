import { runtimeEnvironment, realNotificationsAllowed } from '../../lib/runtime-environment.mjs';
import { sandboxBaseUrl, sandboxEnvironments } from '../../lib/wompi-preview.mjs';

export default function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (runtimeEnvironment() !== 'preview') {
    return response.status(404).json({ error: "No encontrado." });
  }

  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ error: "Método no permitido." });
  }

  const environments = sandboxEnvironments();
  const values = Object.values(environments);
  let baseUrl = null;
  try { baseUrl = sandboxBaseUrl(); } catch { /* report only, no credentials */ }

  return response.status(200).json({
    service: "wompi-config",
    safeForTestPayments: Boolean(baseUrl) && values.every((value) => value === "test"),
    environments,
    returnUrl: baseUrl ? `${baseUrl}/?payment=return` : null,
    eventsUrl: baseUrl ? `${baseUrl}/api/wompi/events` : null,
    realCommunicationsBlocked: !realNotificationsAllowed(),
  });
}
