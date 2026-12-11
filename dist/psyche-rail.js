// The Psyche rail island (ui/src/islands/psyche-rail.tsx). It renders into #psyche as soon as this script
// loads, before the app looks the panel's parts up by ID; the app keeps the panel's place, hidden state,
// focus and events, and fills the four tab panels. This module holds what the island draws from app
// state: the selected tab, the Inbox count, and whether the panel is docked.
(function (root) {
  'use strict';
  var drawn = '', choose = function () {};
  var model = {tab: 'chat', inbox: 0, docked: true, onTab: function (tab) { choose(tab); }};
  // Without the island bundle nothing here can draw. A projection page (dist/projection-source.js) still renders
  // its plain form, so this must not throw while the scripts load.
  if (!root.CompassUI) return;
  var render = root.CompassUI.psycheRail(root.document.getElementById('psyche'));
  render(model);
  root.CovenPsycheRail = {
    // The app syncs often; the island renders only when something it shows has changed.
    draw: function (next) {
      for (var key in next) model[key] = next[key];
      var now = JSON.stringify([model.tab, model.inbox, model.docked]);
      if (now === drawn) return;
      drawn = now;
      render(model);
    },
    onTab: function (next) { choose = next; }
  };
})(window);
