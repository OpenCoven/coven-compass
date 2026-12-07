// The priority surface opens one exact folded request, even if another request arrives while it is open.
window.mountPriorityApproval = function ({next, current, confirmation, decisionState, subjects, openSubject, openInbox}) {
  const $ = id => document.getElementById(id);
  const trigger = $('approvalPriority');
  // The button stays here; its contents are the approval bar island (ui/src/islands/approval-bar.tsx).
  const renderTrigger = window.CompassUI.approvalBar(trigger);
  // The dialog is the approval dialog island (ui/src/islands/approval-dialog.tsx): a shadcn Dialog, or a Drawer
  // on phones. It is in the page only while it is open. This module keeps which request it shows, when it opens
  // and closes, and where focus goes afterwards.
  const renderDialog = window.CompassUI.approvalDialog($('approvalDialogHost'));
  const model = {open: false, title: '', source: '', facts: [], card: null, decision: null, pending: 0,
    onInbox: () => { close(); openInbox(); }, onClose: () => close()};
  const metadata = new WeakMap();
  let candidate = null, inspected = null, lastDecision = '', lastTrigger = '', pending = 0;
  function attribution(item) {
    let facts = metadata.get(item.request);
    if (!facts) {
      facts = window.CovenReviewQueue.attribution(item.project, item.request);
      metadata.set(item.request, facts);
    }
    return facts;
  }
  function close() {
    inspected = null;
    model.open = false; model.card = model.decision = null;
    renderDialog(model);
    window.CovenMobileUI?.sync();
    (trigger.hidden ? $('needBtn') : trigger).focus({preventScroll: true});
  }
  function facts() {
    const {key, project, request} = inspected, {user, device, approver} = attribution(inspected);
    const recorded = value => value === 'Not recorded' ? '' : value || '';
    const subject = subjects(project, request);
    return [
      {label: 'User', value: recorded(user)}, {label: 'Device', value: recorded(device)}, {label: 'Approver', value: recorded(approver)},
      {label: 'Project', value: key},
      {label: 'Mission', value: subject.mission.name, card: subject.mission.card, onOpen: () => openSubject(key, request.mission, null)},
      {label: 'Requesting familiar', value: subject.familiar.name, card: subject.familiar.card, onOpen: () => openSubject(key, request.mission, request.fam)}
    ];
  }
  function syncDialog() {
    if (!inspected) return;
    const {key, project, request} = inspected;
    if (current(key) !== project || project.world.asks.get(request.id) !== request || request.status !== 'open') {
      close();
      return;
    }
    const signature = JSON.stringify(decisionState(project, request));
    if (lastDecision === signature && model.open && model.pending === pending) return;
    if (lastDecision !== signature || !model.open) {
      lastDecision = signature;
      // The card is rebuilt, so focus inside it moves to the title instead of being lost.
      const hadFocus = !!model.card && model.card.contains(document.activeElement);
      model.card = confirmation(project, request);
      model.decision = model.card.decision;
      model.facts = facts();
      model.open = true; model.pending = pending;
      renderDialog(model);
      window.CovenMobileUI?.sync();
      if (hadFocus) $('approvalHeading').focus({preventScroll: true});
      return;
    }
    model.pending = pending;
    renderDialog(model);
  }
  function sync(coven, count) {
    candidate = count ? next(coven) : null; pending = count;
    trigger.hidden = !candidate;
    if (candidate) {
      const {user, device, approver} = attribution(candidate);
      const {key, request} = candidate;
      const signature = JSON.stringify([key, request.id, request.title, user, device, approver, count]);
      if (lastTrigger !== signature) {
        lastTrigger = signature;
        trigger.dataset.project = key; trigger.dataset.request = request.id;
        renderTrigger({approver: approver === 'Not recorded' ? '' : approver, title: request.title, user, device});
        trigger.title = 'Oldest pending request · ' + key + ' · ' + count + ' pending';
      }
    }
    syncDialog();
  }
  trigger.addEventListener('click', () => {
    if (!candidate || candidate.project.world.asks.get(candidate.request.id) !== candidate.request || candidate.request.status !== 'open') return;
    inspected = candidate; lastDecision = '';
    const {request, project} = inspected;
    model.title = request.title;
    model.source = (project.recorded ? 'Imported recording' : 'Local simulation') + ' · Oldest pending request';
    syncDialog();
    if (model.open) $('approvalHeading').focus({preventScroll: true});
  });
  return {sync, close};
};
