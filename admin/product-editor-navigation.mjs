// Presentation only: keeps the existing list DOM and filters while editing.
export function createProductEditorNavigation({
  listPanel, editorPanel, backButton, heading, readListState, restoreListState,
  mayLeave, discardEditor, browser = window,
}) {
  const mobile = browser.matchMedia('(max-width:899px)');
  let editing = false, snapshot = null, revision = 0;
  const sync = () => {
    listPanel.hidden = mobile.matches && editing;
    editorPanel.hidden = mobile.matches && !editing;
    backButton.hidden = !mobile.matches || !editing;
  };
  const atEditorStart = () => {
    const current = ++revision;
    browser.requestAnimationFrame(() => {
      if (current !== revision || !editing || !mobile.matches) return;
      heading.focus({ preventScroll: true });
      editorPanel.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  };
  const enter = () => {
    if (!editing) snapshot = { ...readListState(), scrollY: browser.scrollY, scrollX: browser.scrollX };
    editing = true;
    sync();
    if (mobile.matches) atEditorStart();
  };
  const back = () => {
    if (!editing || !mayLeave()) return false;
    discardEditor();
    editing = false;
    revision++;
    sync();
    if (snapshot) {
      const saved = snapshot;
      restoreListState(saved);
      const current = revision;
      browser.requestAnimationFrame(() => {
        if (current === revision && !editing) browser.scrollTo({ top: saved.scrollY, left: saved.scrollX, behavior: 'instant' });
      });
    }
    return true;
  };
  const reset = () => { editing = false; snapshot = null; revision++; sync(); };
  mobile.addEventListener('change', () => { sync(); if (mobile.matches && editing) atEditorStart(); });
  backButton.addEventListener('click', back);
  sync();
  return { enter, back, reset };
}
