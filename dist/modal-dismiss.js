/* Route a native modal's backdrop click through its Escape/cancel path. */
(() => {
  let pressedDialog = null;

  function backdropDialog(event) {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement) || !dialog.matches(':modal')) return null;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    const outside = event.clientX < left || event.clientX >= right ||
      event.clientY < top || event.clientY >= bottom;
    return outside ? dialog : null;
  }

  document.addEventListener('pointerdown', event => {
    pressedDialog = event.isPrimary && event.button === 0 ? backdropDialog(event) : null;
  }, true);

  document.addEventListener('pointercancel', () => { pressedDialog = null; }, true);

  document.addEventListener('click', event => {
    const dialog = backdropDialog(event);
    const dismiss = event.detail > 0 && dialog && dialog === pressedDialog;
    pressedDialog = null;
    if (!dismiss) return;
    event.preventDefault();
    event.stopPropagation();
    if (typeof dialog.requestClose === 'function') dialog.requestClose();
    else if (dialog.dispatchEvent(new Event('cancel', {cancelable: true}))) dialog.close();
  }, true);
})();
