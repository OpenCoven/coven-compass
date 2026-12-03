// The priority surface opens one exact folded request, even if another request arrives while it is open.
window.mountPriorityApproval = function ({html, next, current, confirmation, decisionState, familiarName, openSubject, openInbox}) {
  const $ = id => document.getElementById(id);
  const trigger = $('approvalPriority'), dialog = $('approvalDialog');
  const metadata = new WeakMap();
  let candidate = null, inspected = null, lastDecision = '', lastTrigger = '';
  function attribution(item) {
    let facts = metadata.get(item.request);
    if (!facts) {
      facts = window.CovenReviewQueue.attribution(item.project, item.request);
      metadata.set(item.request, facts);
    }
    return facts;
  }
  function isTabStop(el) {
    if (el.tabIndex < 0 || el.closest('[hidden],[inert]') || !el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') return false;
    // WebKit can report layout boxes for controls in a collapsed disclosure.
    for (let closed = el.closest('details:not([open])'); closed; closed = closed.parentElement?.closest('details:not([open])')) {
      if (!closed.querySelector(':scope > summary')?.contains(el)) return false;
    }
    return true;
  }
  function close() {
    inspected = null;
    dialog.close();
    $('approvalDecision').replaceChildren();
    (trigger.hidden ? $('needBtn') : trigger).focus({preventScroll: true});
  }
  function syncDialog() {
    if (!inspected) return;
    const {key, project, request} = inspected;
    if (current(key) !== project || project.world.asks.get(request.id) !== request || request.status !== 'open') {
      close();
      return;
    }
    const signature = JSON.stringify(decisionState(project, request));
    if (lastDecision !== signature) {
      lastDecision = signature;
      const decision = $('approvalDecision'), hadFocus = decision.contains(document.activeElement);
      decision.replaceChildren(confirmation(project, request));
      if (hadFocus) $('approvalHeading').focus({preventScroll: true});
    }
  }
  function sync(coven, count) {
    candidate = count ? next(coven) : null;
    trigger.hidden = !candidate;
    if (candidate) {
      const {user, device, approver} = attribution(candidate);
      const {key, request} = candidate;
      const signature = JSON.stringify([key, request.id, request.title, user, device, approver, count]);
      if (lastTrigger !== signature) {
        lastTrigger = signature;
        trigger.dataset.project = key; trigger.dataset.request = request.id;
        $('approvalPriorityApprover').textContent = approver === 'Not recorded' ? '' : ' · ' + approver;
        $('approvalPriorityTitle').textContent = request.title;
        $('approvalPriorityUser').textContent = 'User: ' + user;
        $('approvalPriorityDevice').textContent = 'Device: ' + device;
        trigger.title = 'Oldest pending request · ' + key + ' · ' + count + ' pending';
      }
    }
    syncDialog();
  }
  trigger.addEventListener('click', () => {
    if (!candidate || candidate.project.world.asks.get(candidate.request.id) !== candidate.request || candidate.request.status !== 'open') return;
    inspected = candidate; lastDecision = '';
    const {key, request, project} = inspected, {user, device, approver} = attribution(inspected);
    $('approvalHeading').textContent = request.title;
    $('approvalSource').textContent = (project.recorded ? 'Imported recording' : 'Local simulation') + ' · Oldest pending request';
    const facts = $('approvalFacts');
    facts.replaceChildren();
    for (const [label, value] of [['User', user], ['Device', device], ['Approver', approver], ['Project', key], ['Mission', project.world.missions.get(request.mission)?.name || request.mission], ['Requesting familiar', request.fam && familiarName(request.fam)]]) {
      const field = html('div');
      const text = value || 'Not recorded', detail = html('dd', '', text);
      field.classList.toggle('unrecorded', text === 'Not recorded');
      if (value && (label === 'Mission' || label === 'Requesting familiar')) {
        const link = html('button', 'approval-subject', text); link.type = 'button';
        link.addEventListener('click', () => openSubject(key, request.mission, label === 'Mission' ? null : request.fam));
        detail.replaceChildren(link);
      }
      field.append(html('dt', '', label), detail); facts.append(field);
    }
    syncDialog();
    dialog.showModal(); $('approvalHeading').focus({preventScroll: true});
  });
  $('approvalClose').addEventListener('click', close);
  $('approvalInbox').addEventListener('click', () => { close(); openInbox(); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault(); close();
    } else if (event.key === 'Tab') {
      // Cycle the native controls explicitly; WebKit's keyboard preference can otherwise skip buttons.
      const controls = Array.from(dialog.querySelectorAll('button:enabled,a[href],input:enabled,select:enabled,textarea:enabled,summary'))
        .filter(isTabStop);
      if (!controls.length) return;
      event.preventDefault();
      const index = controls.indexOf(document.activeElement);
      controls[index < 0 ? event.shiftKey ? controls.length - 1 : 0 : (index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
    }
  });
  return {sync, close};
};
