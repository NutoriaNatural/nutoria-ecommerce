import { removeEditorItem } from './product-editor-view-state.mjs';

export function removeProductOption(draft, original, index, confirmRemoval) {
  if (draft.options.length <= 1) return false;
  const option = draft.options[index];
  if (!option) return false;
  const saved = original && (original.variants.length
    ? original.variants.some(v => v.id === option.id)
    : option.id === 'single');
  if (saved && !confirmRemoval(`¿Quitar la presentación ${option.presentation}? Se aplicará al guardar los cambios. Los pedidos históricos no se modificarán.`)) return false;
  removeEditorItem(draft.options, index);
  return true;
}
