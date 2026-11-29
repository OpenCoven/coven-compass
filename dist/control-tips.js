// Icon-only controls name themselves on hover and keyboard focus. The tip repeats the
// control's accessible name (aria-label, else title) and is hidden from assistive tech,
// which already reads that name. A control that shows its own text label gets no tip.
(function (root) {
  'use strict';
  var TARGETS = [
    '#atlasCameraDock button', '#atlasHeader .atlas-actions > :is(button, a)', '#needBtn', '#stopBtn',
    '#workspaceTools > summary', '.psyche .p-h > .btn.icon', '#footHide', '.plan-head .view button'
  ].join(', ');
  var GAP = 8, EDGE = 8, DELAY = 350;

  // A visible label is a descendant span wider than a sliver whose text is more than a count.
  function hasVisibleLabel(el) {
    return Array.prototype.some.call(el.querySelectorAll('span'), function (s) {
      var text = (s.textContent || '').trim();
      return text.length > 0 && !/^\d+$/.test(text) && s.offsetWidth > 2 && s.offsetHeight > 2;
    });
  }
  function labelFor(el) {
    var name = el.getAttribute('aria-label') || el.getAttribute('data-tip-title') || el.getAttribute('title') || '';
    return name.trim();
  }
  // Toward the middle of the screen (below a control in the top half, above one in the
  // bottom half), flipping when that side has no room; always inside the viewport.
  function place(target, tip, viewport) {
    var fitsBelow = target.bottom + GAP + tip.height <= viewport.height - EDGE, fitsAbove = target.top - GAP - tip.height >= EDGE;
    var below = target.top + target.height / 2 < viewport.height / 2 ? fitsBelow || !fitsAbove : !fitsAbove && fitsBelow;
    var y = below ? target.bottom + GAP : Math.max(EDGE, target.top - GAP - tip.height);
    var x = target.left + target.width / 2 - tip.width / 2;
    x = Math.min(Math.max(EDGE, x), Math.max(EDGE, viewport.width - EDGE - tip.width));
    return {x: Math.round(x), y: Math.round(y), side: below ? 'below' : 'above'};
  }

  function mount(doc) {
    var tip = doc.createElement('div'), current = null, timer = 0;
    tip.id = 'controlTip'; tip.className = 'control-tip'; tip.hidden = true;
    tip.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(tip);
    function restoreTitle(el) {
      if (el && el.hasAttribute('data-tip-title')) {
        if (!el.hasAttribute('title')) el.setAttribute('title', el.getAttribute('data-tip-title'));
        el.removeAttribute('data-tip-title');
      }
    }
    function hide() {
      clearTimeout(timer); timer = 0;
      restoreTitle(current); current = null;
      tip.hidden = true;
    }
    function show(el) {
      var label = labelFor(el);
      if (!label || hasVisibleLabel(el) || !el.getClientRects().length) return hide();
      if (current !== el) restoreTitle(current);
      current = el;
      // Park the native title so the browser does not draw a second tooltip.
      if (el.hasAttribute('title')) { el.setAttribute('data-tip-title', el.getAttribute('title')); el.removeAttribute('title'); }
      tip.textContent = label;
      tip.hidden = false;
      var r = el.getBoundingClientRect(), view = doc.documentElement;
      var at = place(r, {width: tip.offsetWidth, height: tip.offsetHeight}, {width: view.clientWidth, height: view.clientHeight});
      tip.dataset.side = at.side;
      tip.style.transform = 'translate(' + at.x + 'px,' + at.y + 'px)';
    }
    function targetOf(ev) {
      var el = ev.target && ev.target.closest ? ev.target.closest(TARGETS) : null;
      return el && !el.disabled ? el : null;
    }
    doc.addEventListener('pointerover', function (ev) {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      var el = targetOf(ev);
      if (!el) { if (current && !(ev.target && ev.target.closest && ev.target.closest(TARGETS) === current)) hide(); return; }
      if (el === current) return;
      clearTimeout(timer);
      timer = setTimeout(function () { show(el); }, tip.hidden ? DELAY : 0);
    });
    doc.addEventListener('pointerout', function (ev) {
      var el = targetOf(ev);
      if (el && !(ev.relatedTarget && el.contains(ev.relatedTarget))) { clearTimeout(timer); if (current === el) hide(); }
    });
    doc.addEventListener('focusin', function (ev) {
      var el = targetOf(ev);
      if (el && el.matches(':focus-visible')) show(el); else if (current) hide();
    });
    doc.addEventListener('focusout', function (ev) { if (current && ev.target === current) hide(); });
    doc.addEventListener('pointerdown', hide, true);
    doc.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && current) hide(); }, true);
    doc.addEventListener('scroll', function () { if (current) hide(); }, true);
    return {hide: hide, element: tip};
  }

  var api = {TARGETS: TARGETS, hasVisibleLabel: hasVisibleLabel, labelFor: labelFor, place: place, mount: mount};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.CovenControlTips = api;
    if (root.document) {
      var start = function () { api.instance = mount(root.document); };
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start);
      else start();
    }
  }
})(globalThis);
