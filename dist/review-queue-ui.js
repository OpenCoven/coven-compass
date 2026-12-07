// The queue keeps the filtered list and its scroll position across a Psyche decision.
window.mountReviewQueue = function ({getRows, read, confirmation, openingFor, watchDecision, inspectEvent, openSubject, html, plural, icons}) {
  const $ = id => document.getElementById(id);
  let queueSelection = null, submittedFromQueue = false, queueKeys = [], queueScroll = 0, queueSignature = '', queueDetailSignature = '';
  let displayedRequest, scope, readDecision, lastReview;
  // The dialog is the review queue island (ui/src/islands/review-queue.tsx): a shadcn Dialog, or a Drawer on
  // phones. Its parts are in the page only while it is open; this module writes their text and fills the list
  // and the open request by ID, as it did when they were static markup.
  const render = window.CompassUI.reviewQueue($('reviewQueueHost'));
  const model = {open: false, fromMap: false, source: '', filter: '',
    onFilter: value => { model.filter = value; syncReviewQueue(); },
    onViewDecision: () => viewDecision(), onClose: () => closeReviewQueue(), onDismiss: () => dismiss()};
  function show() {
    model.open = true; queueSignature = queueDetailSignature = ''; displayedRequest = null;
    render(model);
    window.CovenMobileUI?.sync();
  }
  function hide() {
    if (!model.open) return;
    model.open = false;
    render(model);
    window.CovenMobileUI?.sync();
  }
  const category = row => row.isLimit ? 'Resource limit' : 'Permission';
  function requestMark(row) {
    const mark = html('i', 'queue-mark');
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = row.isLimit ? icons.cap : icons.ward;
    return mark;
  }
  function requestFacts(row, interactive) {
    const facts = html('dl', 'queue-facts');
    for (const [label, value] of [['Project', row.project], ['Mission', row.mission], ['Requester', row.familiar]]) {
      const field = html('div');
      const detail = html('dd', '', value || 'Not recorded');
      if (interactive && value && label !== 'Project') {
        const link = html('button', 'approval-subject', value); link.type = 'button';
        link.addEventListener('click', () => openSubject(row, label === 'Requester'));
        detail.replaceChildren(link);
      }
      field.append(html('dt', '', label), detail);
      facts.append(field);
    }
    return facts;
  }
  function closeReviewQueue() {
    queueSelection = null; submittedFromQueue = false; displayedRequest = null;
    queueKeys = [];
    readDecision = lastReview = null;
    hide();
    if (scope) {
      const origin = scope; scope = null;
      if (origin.kind === 'project') $('needBtn').setAttribute('aria-pressed', 'false');
      origin.close();
    } else {
      $('needBtn').setAttribute('aria-pressed', 'false');
      ($('needBtn').hidden ? $('approvalPriority') : $('needBtn')).focus({preventScroll: true});
    }
  }
  function queueListFocus(key, index) {
    const buttons = Array.from($('queueList').querySelectorAll('button'));
    const next = buttons.find(b => b.dataset.key === key) || buttons[Math.min(index, buttons.length - 1)] || $('queueFilter');
    const list = $('queueList'), scroll = list.scrollTop;
    const row = next.getBoundingClientRect(), viewport = list.getBoundingClientRect();
    const keepScroll = next.dataset.key === key && row.bottom > viewport.top && row.top < viewport.bottom;
    next.focus({preventScroll: true});
    if (keepScroll) {
      list.scrollTop = scroll;
      // WebKit may reveal a partially visible focused row on the next painted frame.
      const restore = () => {
        if (document.activeElement === next && model.open) list.scrollTop = scroll;
      };
      requestAnimationFrame(() => { restore(); requestAnimationFrame(restore); });
    }
    else if (next !== $('queueFilter')) next.scrollIntoView({block: 'nearest'});
  }
  function returnToQueue(message) {
    const {key} = queueSelection, index = Math.max(0, queueKeys.indexOf(key));
    queueSelection = null; submittedFromQueue = false; queueSignature = ''; displayedRequest = null;
    $('queueDetail').replaceChildren();
    syncReviewQueue();
    if (message) $('queueStatus').textContent = message + ' ' + $('queueStatus').textContent;
    $('queueList').scrollTop = queueScroll;
    queueListFocus(key, index);
  }
  function syncReviewQueue() {
    if (!model.open) return;
    const rows = getRows(scope);
    const detail = $('queueDetail'), list = $('queueList');
    if (queueSelection) $('queueOutcome').hidden = true;
    detail.hidden = !queueSelection; list.hidden = $('queueTools').hidden = !!queueSelection;
    $('queueStatus').hidden = !!queueSelection;
    if (queueSelection) {
      const row = rows.find(r => r.key === queueSelection.key);
      if (!row) {
        const evidence = readDecision?.();
        if (scope?.kind === 'project' && readDecision) lastReview = {row: queueSelection, read: readDecision};
        let message = 'This request is no longer pending at this replay position.';
        if (submittedFromQueue && evidence?.position) {
          message = scope?.kind === 'project' ? '' : evidence.decision === 'held' ? 'Request held.' : 'Request allowed.';
        }
        return returnToQueue(message);
      }
      readDecision ??= watchDecision(row);
      const {request, state} = read(row);
      const signature = JSON.stringify([row, state]);
      if (request === displayedRequest && signature === queueDetailSignature) return;
      displayedRequest = request;
      queueDetailSignature = signature;
      const previous = detail.contains(document.activeElement) ? document.activeElement.textContent : null;
      $('queueHeading').textContent = row.title;
      const inspectOnly = scope && scope.kind !== 'project';
      $('queueScope').textContent = !scope ? 'Coven inbox' : inspectOnly ? 'Mission inbox' : 'Project inbox';
      const body = html('div', 'queue-body');
      const kind = html('div', 'queue-kind', category(row));
      kind.classList.toggle('queue-limit', row.isLimit);
      kind.prepend(requestMark(row));
      body.append(kind, requestFacts(row, !inspectOnly));
      if (!inspectOnly) body.append(confirmation(row));
      else if (request.detail && request.detail !== row.title) {
        const isPath = /^(?:\/|[A-Za-z]:[\\/])[^\r\n]*$/.test(request.detail);
        const field = html('div', 'queue-payload');
        field.append(html('span', 'queue-label', isPath ? 'Requested path' : 'Request details'),
          html(isPath ? 'code' : 'p', '', request.detail));
        body.append(field);
      }
      const footer = html('footer', 'queue-actions');
      const back = html('button', 'btn queue-back', 'Back to queue'); back.type = 'button';
      back.addEventListener('click', () => returnToQueue());
      footer.append(back);
      detail.replaceChildren(body, footer);
      const opening = openingFor(row, request);
      if (opening) {
        const inspect = html('button', inspectOnly ? 'btn pri' : 'btn', 'Inspect opening event'); inspect.type = 'button';
        inspect.addEventListener('click', () => {
          hide();
          if (!scope) $('needBtn').setAttribute('aria-pressed', 'false');
          inspectEvent(opening, () => {
            show();
            if (!scope) $('needBtn').setAttribute('aria-pressed', 'true');
            const stillPending = getRows(scope).some(candidate => candidate.key === row.key);
            returnToQueue(stillPending ? '' : 'This request is no longer pending at this replay position.');
          }, scope);
        });
        footer.append(inspect);
      } else {
        body.append(html('p', 'queue-note', 'The opening event is unavailable in this recording.'));
      }
      if (previous) (Array.from(detail.querySelectorAll('button')).find(b => b.textContent === previous && !b.disabled) || back).focus();
      return;
    }
    const query = $('queueFilter').value.trim().toLowerCase();
    const matches = rows.filter(r => [r.project, r.mission, r.familiar || 'Requester not recorded', r.title, category(r)].join(' ').toLowerCase().includes(query));
    const evidence = lastReview?.read();
    const outcome = $('queueOutcome'), action = $('queueViewDecision');
    const lostFocus = document.activeElement === action && !evidence?.position;
    outcome.hidden = !evidence;
    action.hidden = !evidence?.position;
    const signature = JSON.stringify([rows.length, matches, query, evidence?.position, evidence?.unavailable, evidence?.decision]);
    if (signature === queueSignature) return;
    queueSignature = signature;
    if (evidence) {
      $('queueOutcomeText').textContent = evidence.unavailable
        ? 'A matching decision event could not be verified for ' + lastReview.row.title + '.'
        : (evidence.decision === 'held' ? 'Held' : 'Allowed once') + ' · ' + lastReview.row.title;
    }
    if (lostFocus) $('queueFilter').focus({preventScroll: true});
    const focused = document.activeElement.dataset.key, index = Math.max(0, queueKeys.indexOf(focused)), scroll = list.scrollTop;
    queueKeys = matches.map(r => r.key);
    $('queueHeading').textContent = scope ? scope.name : 'Needs review';
    $('queueScope').textContent = scope?.kind === 'project' ? 'Project inbox' : scope ? 'Mission inbox · ' + scope.project : 'Coven inbox';
    let empty = 'Inbox clear. No pending requests across the Coven.';
    if (scope) empty = scope.kind === 'project' ? 'No pending requests for this Project.' : 'No pending requests for this mission.';
    $('queueStatus').textContent = !rows.length ? empty : !matches.length ? 'No matching requests. Change or clear your filter.' : (query ? matches.length + ' of ' : '') + plural(rows.length, 'pending request');
    list.replaceChildren();
    let previousProject;
    const perProject = new Map();
    for (const row of matches) perProject.set(row.project, (perProject.get(row.project) || 0) + 1);
    for (const row of matches) {
      if (!scope && row.project !== previousProject) {
        // The Coven inbox groups by Project; each heading carries its request count.
        const heading = html('h3', '', row.project), count = perProject.get(row.project);
        // aria-label is not announced on a plain span, so the digit is hidden and spelled out.
        const badge = html('span', 'queue-count', String(count));
        badge.setAttribute('aria-hidden', 'true');
        heading.append(badge, html('span', 'sr-only', ', ' + plural(count, 'request')));
        list.appendChild(heading);
      }
      previousProject = row.project;
      const button = html('button', 'queue-row'); button.type = 'button'; button.dataset.key = row.key;
      const kind = category(row);
      const requester = row.familiar || 'Requester not recorded';
      button.setAttribute('aria-label', [row.title, row.project, row.mission, row.familiar].filter(Boolean).join(', '));
      button.setAttribute('aria-description', row.familiar ? kind : kind + ' · ' + requester);
      button.classList.toggle('queue-limit', row.isLimit);
      const meta = html('span', 'queue-meta', [(!scope || scope.kind === 'project') && row.mission, requester, kind].filter(Boolean).join(' · '));
      button.append(requestMark(row), html('b', '', row.title), meta);
      button.addEventListener('click', () => {
        queueScroll = list.scrollTop; readDecision = null; queueSelection = row; queueDetailSignature = '';
        syncReviewQueue(); $('queueHeading').focus();
      });
      list.appendChild(button);
    }
    list.scrollTop = scroll;
    if (focused) queueListFocus(focused, index);
  }
  function open(origin = null) {
    scope = origin; readDecision = lastReview = null;
    model.fromMap = scope?.kind === 'project';
    model.source = scope?.source || '';
    model.filter = '';
    queueSelection = null; submittedFromQueue = false;
    show();
    $('queueFilter').value = '';
    syncReviewQueue(); $('queueList').scrollTop = queueScroll = 0;
    const rows = scope && getRows(scope);
    if (rows && rows.length === 1) {
      queueSelection = rows[0]; queueDetailSignature = '';
      syncReviewQueue(); $('queueHeading').focus();
    } else $('queueFilter').focus();
    if (!scope) $('needBtn').setAttribute('aria-pressed', 'true');
  }
  function viewDecision() {
    const evidence = lastReview?.read();
    if (!evidence?.position) return syncReviewQueue();
    const scroll = $('queueList').scrollTop, signature = queueSignature, status = $('queueStatus').textContent;
    hide();
    inspectEvent(evidence, () => {
      show();
      syncReviewQueue();
      // Nothing changed while the event was open: the queue reads as it did, with any note in its status line.
      if (queueSignature === signature) $('queueStatus').textContent = status;
      const action = $('queueViewDecision');
      (action.hidden ? $('queueFilter') : action).focus({preventScroll: true});
      $('queueList').scrollTop = scroll;
    }, scope);
  }
  // Escape, a backdrop press and a drag on the drawer's handle all take one step back.
  function dismiss() {
    if (queueSelection && !scope?.closeFromDetail) returnToQueue(); else closeReviewQueue();
  }

  return {open, close: closeReviewQueue, sync: syncReviewQueue, deciding(project, id) {
    if (queueSelection?.project === project && queueSelection.id === id) submittedFromQueue = true;
  }};
};
