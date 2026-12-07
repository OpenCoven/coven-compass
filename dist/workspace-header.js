// The workspace header island (ui/src/islands/workspace-header.tsx). mount() adds #atlasHeader to the
// workspace bar and renders the island, before the app looks its controls up by ID; the app's modules
// keep those controls' events and state. This module holds what the island draws from app state:
// Inbox's count, Stop with its confirmation, and whether the Psyche rail is showing.
(function (root) {
  'use strict';
  var doc = root.document, render = null, drawn = '';
  var handlers = {press: function () {}, cancel: function () {}, confirm: function () {}, dismiss: function () {}};
  var togglePsyche = function () {};
  var model = {
    inbox: {count: 0, coven: true},
    stop: {hidden: true, stopped: false, disabled: false, project: '', open: false},
    psyche: {open: false},
    onPsycheToggle: function () { togglePsyche(); },
    onStopPress: function () { handlers.press(); },
    onStopCancel: function () { handlers.cancel(); },
    onStopConfirm: function () { handlers.confirm(); },
    onStopDismiss: function () { handlers.dismiss(); }
  };
  // The app syncs on every frame of a replay; the island renders only when something it shows has changed.
  function draw() {
    var next = JSON.stringify([model.inbox, model.stop, model.psyche]);
    if (!render || next === drawn) return;
    drawn = next;
    render(model);
  }
  // Called once when the renderer boots. Another projection source never boots it, and shows no app chrome.
  function mount() {
    if (render) return;
    var bar = doc.getElementById('workspaceBar'), host = doc.createElement('header');
    host.className = 'atlas-header'; host.id = 'atlasHeader';
    bar.insertBefore(host, bar.firstChild);
    render = root.CompassUI.header(host);
    draw();
    // The Tools panel is static markup. It joins the island's <details>, whose only React child is its summary.
    doc.getElementById('workspaceTools').append(doc.getElementById('workspaceUtilities'));
    // A press on a header control that keeps its events from the page (atlas-ui.js) still closes the confirmation.
    host.addEventListener('pointerdown', function (ev) {
      if (model.stop.open && !doc.getElementById('stopBtn').contains(ev.target)) handlers.dismiss();
    }, true);
  }
  root.CovenWorkspaceHeader = {
    mount: mount,
    inbox: function (count, coven) { model.inbox = {count: count, coven: coven}; draw(); },
    stop: function (state) { model.stop = state; draw(); },
    psyche: function (open) { model.psyche = {open: open}; draw(); },
    onStop: function (next) { handlers = next; },
    onPsyche: function (next) { togglePsyche = next; }
  };
})(window);
