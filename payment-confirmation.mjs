// Only server-returned payment information is passed to this view.
export function renderPaymentConfirmation(container, result = {}) {
  const document = container.ownerDocument;
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const approved = result.status === 'APPROVED' && result.orderStatus === 'confirmed' &&
    typeof result.id === 'string' && Boolean(result.id.trim()) &&
    typeof result.reference === 'string' && Boolean(result.reference.trim()) &&
    result.currency === 'COP' && Number.isSafeInteger(result.amountInCents) && result.amountInCents > 0;
  const pending = result.status === 'PENDING';
  const rejected = ['DECLINED', 'VOIDED', 'ERROR'].includes(result.status);
  container.hidden = false;
  container.classList.add('payment-confirmation');
  container.dataset.paymentState = approved ? 'approved' : pending ? 'pending' : rejected ? 'rejected' : 'verifying';
  container.replaceChildren();
  const heading = element('h2', approved ? '¡Gracias por tu compra!' : pending ? 'Tu pago está pendiente' : rejected ? 'El pago no fue aprobado' : 'Verificando el resultado del pago…');
  container.append(heading, element('p', approved ? 'Pago aprobado y pedido confirmado.' : pending ?
    'Estamos esperando la confirmación del pago. No realices otro pago mientras se actualiza su estado.' : rejected ?
    'Tu compra no quedó confirmada. Puedes revisar el carrito antes de intentarlo nuevamente.' :
    'Aún no podemos confirmar tu compra. Consulta nuevamente el estado antes de intentar otro pago.'));
  if (approved) {
    const summary = element('dl', '', 'payment-confirmation__summary');
    const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(result.amountInCents / 100);
    for (const [label, value] of [['Referencia', result.reference], ['Total pagado', money]]) {
      const row = element('div'); row.append(element('dt', label), element('dd', value)); summary.append(row);
    }
    container.append(summary,
      element('p', 'Entrega estimada de 1 a 4 días hábiles desde la confirmación del pago.', 'payment-confirmation__delivery'),
      element('p', 'Recibirás por correo las novedades y el seguimiento de tu pedido.'));
  } else if (result.reference) {
    container.append(element('p', `Referencia: ${String(result.reference)}`, 'payment-confirmation__reference'));
  }
  const actions = element('div', '', 'payment-confirmation__actions');
  const explore = element('a', 'Seguir explorando productos', 'cart-gold-button');
  explore.href = '/todos-los-productos/';
  const help = element('a', '¿Necesitas ayuda? Escríbenos por WhatsApp', 'payment-confirmation__help');
  const reference = approved ? ` sobre mi pedido ${result.reference}` : ' con el estado de mi pago';
  help.href = `https://wa.me/573117411563?text=${encodeURIComponent(`Hola, Nutoria. Necesito ayuda${reference}.`)}`;
  help.target = '_blank'; help.rel = 'noopener noreferrer';
  actions.append(explore, help); container.append(actions);
  return approved;
}
