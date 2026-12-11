// Workspace views share mission identity, replay data and the existing inspector.
(function () {
  'use strict';

  const pageSize = 40, tablePageSize = 25;
  const filterKeys = ['projectFilter', 'stateFilter', 'leadFilter'];
  const measures = ['usd', 'tokens', 'minutes'];
  const primary = new Set(['name', 'state', 'needs']);
  const {time: clock} = window.CovenEventPresentation;
  const decisionSignals = {
    'gate.requested': ['Approval requested', 'M5 9h10v8H5zm2 0V6a3 3 0 1 1 6 0v3'],
    'gate.resolved': ['Request resolved', 'M3 10l4 4L17 4'],
    'mission.paused': ['Mission paused', 'M7 4v12m6-12v12'],
    'project.stopped': ['Project stopped', 'M7 4v12m6-12v12']
  };
  const eventSignals = {
    gate: ['Approval', 'M5 9h10v8H5zm2 0V6a3 3 0 1 1 6 0v3'],
    limit: ['Resource limit', 'M10 3l8 14H2zm0 5v4m0 2v1'],
    artifact: ['Deliverable', 'M5 3h7l3 3v11H5zm6 0v4h4M8 11h4m-4 3h4'],
    mission: ['Mission', 'M10 2l7 4v8l-7 4-7-4V6z']
  };
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function button(cls, text, run) {
    const el = node('button', cls, text);
    el.type = 'button';
    el.addEventListener('click', run);
    return el;
  }
  function select(id, label, choices) {
    const wrap = node('label', 'reader-control'), el = node('select');
    el.id = id;
    for (const [value, title] of choices) {
      const option = node('option', '', title);
      option.value = value;
      el.append(option);
    }
    wrap.append(node('span', '', label), el);
    return {wrap, el};
  }
  function identify(el, row) {
    el.dataset.project = row.project;
    el.dataset.mission = row.id;
    return el;
  }
  function keyFor(kind, row) {
    const key = [kind, row.project, row.id];
    if (kind === 'event') key.push(row.position);
    return JSON.stringify(key);
  }

  function projectPicker(change) {
    const control = node('details', 'reader-project-filter');
    const summary = node('summary', '', 'Project');
    const value = node('span', 'disclosure-preview', 'All');
    summary.append(value);
    const panel = node('div', 'reader-filter-panel');
    const search = node('input');
    search.type = 'search'; search.placeholder = 'Find a Project'; search.autocomplete = 'off';
    search.setAttribute('aria-label', 'Find a Project');
    const choices = node('div', 'reader-filter-choices');
    panel.append(search, choices); control.append(summary, panel);
    let names = [], selected = '', signature;
    function renderChoices() {
      const term = search.value.trim().toLowerCase();
      const options = [...(term ? [] : ['']), ...names.filter(name => name.toLowerCase().includes(term))];
      choices.replaceChildren(...options.map(name => {
        const option = button('', name || 'All Projects', () => {
          control.open = false; summary.focus(); change(name);
        });
        option.setAttribute('aria-pressed', String(name === selected));
        return option;
      }));
      if (!options.length) choices.append(node('p', '', 'No Projects match.'));
    }
    search.addEventListener('input', renderChoices);
    control.addEventListener('toggle', () => {
      if (!control.open) {
        search.value = '';
        renderChoices();
      } else if (!panel.contains(document.activeElement)) search.focus({preventScroll: true});
    });
    control.addEventListener('keydown', event => {
      if (!control.open) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); control.open = false; summary.focus();
      }
      if (event.target === search && event.key === 'ArrowDown') {
        event.preventDefault(); choices.querySelector('button')?.focus();
      }
    });
    control.addEventListener('focusout', event => {
      if (event.relatedTarget && !control.contains(event.relatedTarget)) control.open = false;
    });
    document.addEventListener('pointerdown', event => {
      if (control.open && !control.contains(event.target)) control.open = false;
    });
    return {control, update(options, pick) {
      const next = JSON.stringify([options, pick]);
      if (next === signature) return;
      signature = next; names = options; selected = pick;
      value.textContent = pick || 'All';
      renderChoices();
    }};
  }

  function mount(api) {
    const model = window.CovenReaderModel, fields = model.fields, columns = ['name', 'needs', 'project', 'lead', 'state', 'nearest'];
    const headerSlot = document.getElementById('atlasViewSlot');      // in the workspace header island
    const stage = document.getElementById('stage'), svg = document.getElementById('plan');
    const mapTabIndex = stage.tabIndex;
    const launcher = document.getElementById('launcher');
    const mapLauncherHome = document.createComment('Map Psyche launcher');
    launcher.before(mapLauncherHome);
    const display = node('div', 'reader-display');
    display.id = 'readerDisplay';
    display.setAttribute('role', 'tablist');
    display.setAttribute('aria-label', 'Workspace view');
    // The tabs are drawn by the view switcher island (ui/src/islands/view-switcher.tsx). This module keeps
    // the tablist, where it sits, selection and keys.
    window.CompassUI.viewSwitcher(display);
    const tabs = Array.from(display.querySelectorAll('[role="tab"]'));
    for (const tab of tabs) {
      const key = tab.dataset.view;
      tab.addEventListener('click', () => {
        if (lastView === key) return;
        const origin = capture();
        if (lastView && lastView !== 'map') api.remember(origin.key, origin.scroll);
        api.change({display: key});
        tab.focus({preventScroll: true});
      });
    }
    display.addEventListener('keydown', event => {
      const index = tabs.indexOf(event.target);
      if (index < 0) return;
      const next = {ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length,
        Home: 0, End: tabs.length - 1}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      tabs[next].click();
    });
    const work = node('section', 'reader-workspace');
    work.id = 'readerWorkspace'; work.hidden = true;
    work.setAttribute('role', 'tabpanel');
    const eventPane = node('aside', 'reader-event-pane');
    eventPane.id = 'readerEventPane';
    eventPane.setAttribute('aria-label', 'Selected event');
    const scroll = node('div', 'reader-scroll'); scroll.id = 'readerScroll';
    const inner = node('div', 'reader-inner');
    const heading = node('div', 'reader-heading'), title = node('h2'); title.id = 'readerTitle';
    const count = node('span', 'reader-count'); count.setAttribute('role', 'status');
    heading.append(title, count);
    const controls = node('div', 'reader-controls');
    const searchLabel = node('label', 'reader-search'), search = node('input');
    search.id = 'readerSearch'; search.type = 'search'; search.placeholder = 'Search missions'; search.autocomplete = 'off';
    searchLabel.append(node('span', 'sr', 'Search missions'), search);
    const sort = select('readerSort', 'Sort by', columns.map(key => [key, key === 'needs' ? 'Requests' : fields[key].label]));
    const direction = button('reader-direction', '', () => api.change({descending: !api.state().descending})); direction.id = 'readerDirection';
    const sortGroup = node('div', 'reader-sort'); sortGroup.append(sort.wrap, direction);
    const measure = node('fieldset', 'reader-measure');
    measure.id = 'readerMeasure';
    measure.appendChild(node('legend', 'sr', 'Resource'));
    const measureOptions = measures.map(key => {
      const label = node('label'), input = node('input', 'sr');
      input.type = 'radio'; input.name = 'reader-measure'; input.value = key;
      input.addEventListener('change', () => api.change({measure: key}));
      label.append(input, node('span', null, model.resourceFields[key].label));
      measure.appendChild(label);
      return input;
    });
    let compareMode = 'chart';
    const compareTools = node('div', 'reader-compare-tools');
    const presentation = node('div', 'reader-compare-mode');
    presentation.setAttribute('role', 'group');
    presentation.setAttribute('aria-label', 'Comparison format');
    for (const [value, label] of [['chart', 'Chart'], ['table', 'Table']]) {
      const control = button('', label, () => {
        compareMode = value;
        for (const choice of presentation.children) choice.setAttribute('aria-pressed', String(choice === control));
        render();
      });
      control.setAttribute('aria-pressed', String(value === compareMode));
      presentation.append(control);
    }
    const ranking = select('readerCompareOrder', 'Order by', [['desc', 'Highest usage'], ['asc', 'Lowest usage']]);
    ranking.el.addEventListener('change', () => { lastQuery = null; update(); });
    compareTools.append(presentation, ranking.wrap);
    const filters = node('div', 'reader-filters');
    filters.id = 'readerFilterFields';
    const filterToggle = button('reader-filter-toggle', 'Filters', () => {
      const open = filterToggle.getAttribute('aria-expanded') === 'true';
      filterToggle.setAttribute('aria-expanded', String(!open));
    });
    filterToggle.setAttribute('aria-controls', filters.id);
    filterToggle.setAttribute('aria-expanded', 'false');
    const filterCount = node('span', 'reader-filter-count', '0');
    filterToggle.append(' ', filterCount);
    const project = projectPicker(projectFilter => api.change({projectFilter}));
    const status = select('readerStateFilter', 'State', [['', 'All'], ...api.missionStates]);
    const leads = select('readerLeadFilter', 'Lead', [['', 'All']]);
    status.el.addEventListener('change', () => api.change({stateFilter: status.el.value}));
    leads.el.addEventListener('change', () => api.change({leadFilter: leads.el.value}));
    filters.append(project.control, status.wrap, leads.wrap);
    const tabsFilter = node('div', 'reader-attention');
    tabsFilter.setAttribute('role', 'group'); tabsFilter.setAttribute('aria-label', 'Mission attention');
    const allMissions = button('', 'All missions', () => api.change({attentionOnly: false}));
    const needsAttention = button('', 'Needs attention', () => api.change({attentionOnly: true}));
    const attentionCount = node('span', 'reader-attention-count');
    const attentionGroup = node('div', 'reader-attention-group');
    needsAttention.append(' ', attentionCount);
    attentionGroup.append(allMissions, needsAttention); tabsFilter.append(attentionGroup);
    const chips = node('div', 'reader-filter-chips');
    controls.append(searchLabel, filterToggle, filters, sortGroup, measure);
    let decisionsOnly = false, timelineTotal = 0, cursorEvent = null, inspectedEventKey = null;
    const timelineTools = node('div', 'reader-timeline-tools');
    const timelineModes = node('div', 'reader-timeline-modes');
    timelineModes.setAttribute('role', 'group');
    timelineModes.setAttribute('aria-label', 'Timeline events');
    function setTimelineMode(decisions) {
      decisionsOnly = decisions;
      update();
    }
    const allEvents = button('', 'All events', () => setTimelineMode(false));
    const decisions = button('', 'Decisions', () => setTimelineMode(true));
    timelineModes.append(allEvents, decisions);
    timelineTools.append(timelineModes, node('span', 'reader-order', 'Newest first'));
    controls.append(timelineTools);
    const playhead = button('reader-playhead', 'Go to playhead', goToPlayhead);
    playhead.hidden = true;
    scroll.addEventListener('scroll', syncPlayhead, {passive: true});
    controls.append(compareTools);
    const notice = node('div', 'reader-filter-notice'); notice.id = 'readerFilterNotice';
    const noticeText = node('span'); noticeText.setAttribute('role', 'status');
    const resetFilters = () => {
      search.focus();
      api.change({search: '', owner: null, projectFilter: '', stateFilter: '', leadFilter: '', attentionOnly: false});
    };
    const clear = button('', 'Clear filters', resetFilters); clear.id = 'readerClear';
    notice.append(noticeText, clear);
    const results = node('div', 'reader-results');
    const pager = node('nav', 'reader-pager'); pager.setAttribute('aria-label', 'Result pages');
    const previous = button('', 'Previous', () => goPage(page - 1));
    const next = button('', 'Next', () => goPage(page + 1));
    const range = node('span'); pager.append(range, previous, next);
    const card = node('div', 'reader-card');
    card.append(controls, tabsFilter, chips, notice, results, pager);
    inner.append(heading, card); scroll.append(inner); work.append(scroll, eventPane);
    document.querySelector('.plan-body').append(work);

    let page = 0, data = [], lastRows, lastEvents, lastQuery, lastView;
    let compact = false, renderedPage = -1, renderIdentity = '', activeKey = null;
    const expanded = new Set();
    let leadOptions = '', chipSignature = '';
    const size = () => lastView === 'table' ? tablePageSize : pageSize;
    const mobileQuery = matchMedia('(max-width: 759px)');
    function placeControl() {
      const mobileScope = document.getElementById('atlasMobileMap');
      // Every dock item is an icon and a label (reader-views.css). The icons are the ones the islands use for the
      // same things: Castle for a project (left rail), Target for missions (header).
      const dockItem = (control, name, icon) => {
        const glyph = node('span', 'reader-mobile-tool-icon');
        glyph.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + icon + '</svg>';
        control.replaceChildren(glyph, node('span', 'reader-mobile-tool-label', name));
      };
      const projectIcon = '<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5H6"/><path d="M22 11H2"/><path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9"/><path d="M6 3v8"/>';
      if (mobileScope && !mobileScope.querySelector('.reader-mobile-tool-icon')) {
        dockItem(mobileScope, 'Coven', '<path d="m10.586 5.414-5.172 5.172"/><path d="m18.586 13.414-5.172 5.172"/><path d="M6 12h12"/><circle cx="12" cy="20" r="2"/><circle cx="12" cy="4" r="2"/><circle cx="20" cy="12" r="2"/><circle cx="4" cy="12" r="2"/>');
        mobileScope.setAttribute('aria-label', 'Show Coven scope');
        const tools = [
          ['atlasMobileMissions', 'Missions', '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'],
          ['atlasMobileActivity', 'Activity', '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>'],
          ['atlasMobileView', 'Camera', '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>']
        ];
        for (const [id, name, icon] of tools) {
          const control = document.getElementById(id);
          dockItem(control, name, icon);
          control.title = name;
        }
      }
      if (mobileQuery.matches && mobileScope) {
        let project = document.getElementById('readerMobileProject');
        if (!project) {
          project = button('', 'Project', () => document.getElementById('atlasProject').click());
          project.id = 'readerMobileProject';
          dockItem(project, 'Project', projectIcon);
          mobileScope.after(project);
        }
        const isCoven = api.state().scope === 'coven';
        project.setAttribute('aria-pressed', String(!isCoven));
        mobileScope.setAttribute('aria-pressed', String(isCoven));
        if (innerWidth < 600 && project.nextElementSibling !== display) project.after(display);
      } else if (mobileScope) {
        // Wider than that the dock has no Project button: Coven is a plain action there, not one of a pair, and a
        // pressed state left over from a narrower window would show it as selected whatever the scope is.
        mobileScope.removeAttribute('aria-pressed');
      }
      if ((!mobileQuery.matches || innerWidth >= 600) && display.parentElement !== headerSlot) {
        headerSlot.append(display);
      }
    }
    mobileQuery.addEventListener('change', placeControl);
    matchMedia('(min-width: 600px)').addEventListener('change', placeControl);
    // Mobile chrome is mounted on its first viewport measurement.
    if (!document.getElementById('atlasMobileMap')) {
      const chromeObserver = new MutationObserver(() => {
        if (document.getElementById('atlasMobileMap')) { chromeObserver.disconnect(); placeControl(); }
      });
      chromeObserver.observe(document.body, {childList: true});
    }
    function capture() {
      const key = document.activeElement?.dataset.readerKey || activeKey;
      return {key, scroll: scroll.scrollTop};
    }
    function open(kind, row) {
      activeKey = keyFor(kind, row);
      api.remember(activeKey, scroll.scrollTop);
      if (kind === 'event') { inspectedEventKey = activeKey; api.openEvent(row); }
      else if (kind === 'requests') api.openRequests(row);
      else api.openMission(row);
    }
    search.addEventListener('input', () => api.change({search: search.value}));
    sort.el.addEventListener('change', () => changeSort(sort.el.value));
    work.addEventListener('focusin', ev => { if (ev.target.dataset.readerKey) activeKey = ev.target.dataset.readerKey; });
    function changeSort(key) {
      const state = api.state();
      api.change({sort: key, descending: state.sort === key ? !state.descending : ['needs', 'nearest'].includes(key)});
    }
    function missionButton(row, kind = 'mission') {
      const el = identify(button('reader-mission', row.name, () => open(kind, row)), row);
      el.dataset.readerKey = keyFor(kind, row);
      return el;
    }
    function lead(row) {
      const item = node('span', 'reader-lead');
      if (row.leadKey) {
        const glyph = node('span', 'reader-lead-glyph');
        glyph.innerHTML = api.familiarGlyph(row.leadKey);
        item.append(glyph);
      }
      item.append(document.createTextNode(fields.lead.text(row)));
      return item;
    }
    function markSelected(el, row) {
      const selected = api.state().selected;
      if (selected && row.project === selected.project && row.id === selected.id) el.classList.add('reader-selected');
      return identify(el, row);
    }
    function pressure(row, scale) {
      const {metric, text} = model.pressure(row);
      const item = node('div', 'reader-pressure');
      if (!metric) { item.append(node('span', 'reader-muted', text)); return item; }
      const reading = node('div', 'reader-pressure-reading');
      reading.append(node('span', '', metric.label), node('strong', '', metric.percent + '%'));
      const bar = node('div', 'reader-pressure-track'); bar.setAttribute('aria-hidden', 'true');
      bar.style.setProperty('--cap', (100 / scale) + '%');
      bar.style.setProperty('--fill', (100 * metric.ratio / scale) + '%');
      bar.append(node('span', 'reader-pressure-fill'), node('span', 'reader-pressure-cap'));
      if (row.state !== 'sealed' && metric.ratio >= api.warningAt) item.classList.add('reader-pressure-warn');
      item.append(reading, bar);
      if (text) item.append(node('small', 'reader-pressure-over', text));
      return item;
    }
    function requestCell(row) {
      if (!(row.needs > 0)) return node('span', 'reader-muted', row.needs === 0 ? 'None' : 'Unknown');
      const action = button('reader-request', 'Review ' + row.needs, () => open('requests', row));
      action.dataset.readerKey = keyFor('requests', row);
      action.setAttribute('aria-label', action.textContent + ' for ' + row.name + ' in ' + row.project);
      return action;
    }
    function facts(row, scale) {
      const details = node('details', 'reader-facts');
      const summary = node('summary', 'reader-project-details', row.project || 'Mission details');
      summary.setAttribute('aria-label', [row.project, 'Mission details for ' + row.name].filter(Boolean).join(' · '));
      const dl = node('dl');
      for (const [key, content] of [['lead', lead(row)], ['nearest', pressure(row, scale)]]) {
        const dd = node('dd'); dd.append(content);
        dl.append(node('dt', '', fields[key].label), dd);
      }
      const key = keyFor('facts', row); summary.dataset.readerKey = key;
      details.open = expanded.has(key);
      details.append(summary, dl);
      return details;
    }
    function tableFor(rows, state) {
      const table = node('table', 'reader-table'); table.setAttribute('aria-label', 'Missions');
      // Every displayed bar uses the same scale, even across pages.
      const maxRatio = data.reduce((max, row) => Math.max(max, model.nearest(row)?.ratio ?? 0), 1);
      const scale = Math.max(1.2, Math.ceil(maxRatio * 10) / 10);
      const head = table.createTHead().insertRow(), body = table.createTBody();
      for (const key of columns) {
        const th = node('th'); th.scope = 'col'; th.dataset.field = key;
        if (key === state.sort && (!compact || primary.has(key))) th.setAttribute('aria-sort', state.descending ? 'descending' : 'ascending');
        const action = button('reader-column', key === 'needs' ? 'Requests' : fields[key].label, () => changeSort(key));
        action.setAttribute('aria-label', 'Sort by ' + fields[key].label);
        action.dataset.readerSort = key; action.dataset.readerKey = JSON.stringify(['sort', key]);
        th.append(action); head.append(th);
      }
      for (const row of rows) {
        const tr = markSelected(body.insertRow(), row);
        for (const key of columns) {
          const cell = key === 'name' ? node('th') : node('td');
          cell.dataset.field = key;
          if (key === 'name') {
            cell.scope = 'row'; cell.append(missionButton(row));
            if (row.requestTitle) cell.append(node('small', 'reader-request-reason', row.requestTitle));
            if (compact) cell.append(facts(row, scale));
          } else if (key === 'lead') cell.append(lead(row));
          else if (key === 'needs') cell.append(requestCell(row));
          else if (key === 'nearest') cell.append(pressure(row, scale));
          else if (key === 'state') {
            const badge = node('span', 'reader-state', fields.state.text(row));
            badge.dataset.state = row.state;
            cell.append(badge);
            if (row.blocker) cell.append(node('small', 'reader-blocker', row.blocker));
          } else cell.append(node('span', 'reader-muted', fields[key].text(row)));
          tr.append(cell);
        }
      }
      return table;
    }
    function syncPlayhead() {
      if (lastView !== 'timeline' || !cursorEvent) { playhead.hidden = true; return; }
      const marker = results.querySelector('.reader-event[data-cursor="current"]');
      const group = marker?.closest('details');
      const visibleMarker = group && !group.open ? group.firstElementChild : marker;
      const frame = scroll.getBoundingClientRect(), rect = visibleMarker?.getBoundingClientRect();
      playhead.hidden = Boolean(rect && rect.bottom > frame.top && rect.top < frame.bottom);
    }
    function goToPlayhead() {
      if (!cursorEvent) return;
      if (decisionsOnly && !decisionSignals[cursorEvent.type]) setTimelineMode(false);
      const at = data.indexOf(cursorEvent);
      if (at < 0) return;
      page = Math.floor(at / size());
      render();
      const marker = results.querySelector('.reader-event[data-cursor="current"]');
      const group = marker?.closest('details');
      if (group) group.open = true;
      marker?.focus({preventScroll:true});
      marker?.scrollIntoView({block:'center'});
    }
    function timelineFor(events) {
      const surface = node('div', compact ? 'reader-chronology' : 'reader-lanes');
      const routine = event => {
        if (event.type === 'mission.progress') return 'progress updates';
        if (['agent.state', 'agent.spawned', 'agent.retired'].includes(event.type)) return 'agent updates';
        return '';
      };
      function eventRow(event) {
        const el = markSelected(button('reader-event', '', () => open('event', event)), event);
        const when = clock(event.time);
        const relative = {current: 'Replay position', later: 'After replay position'}[event.relative];
        const time = node('span', 'reader-time', when);
        if (event.relative === 'current') time.append(node('small', 'reader-relative', relative));
        if (relative) el.dataset.cursor = event.relative;
        el.dataset.category = event.category;
        el.dataset.position = String(event.position);
        el.dataset.readerKey = keyFor('event', event);
        const body = node('span', 'reader-event-body');
        const decision = decisionSignals[event.type];
        const title = event.activity || (decision ? decision[0] : event.type === 'agent.state' ? event.label : event.headline || event.label);
        const label = node('b', '', title);
        const signal = decision || eventSignals[event.category];
        if (signal) {
          const glyph = node('span', 'reader-event-icon');
          glyph.title = signal[0];
          glyph.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + signal[1] + '"/></svg>';
          label.prepend(glyph);
        }
        body.append(label);
        const detail = event.activity ? event.actor : event.detail;
        if (detail && detail !== title && (event.activity || decision || event.type === 'agent.state' || event.headline === event.label)) body.append(node('small', '', detail));
        el.append(time, body);
        if (keyFor('event', event) === inspectedEventKey || event.relative === 'current') el.append(node('small', 'reader-position', '#' + event.position));
        el.setAttribute('aria-label', [event.name, event.project, title, detail, when, relative, 'event ' + event.position].filter(Boolean).join(', '));
        return el;
      }
      function appendEvents(parent, items) {
        for (let i = 0; i < items.length;) {
          const first = items[i], category = routine(first);
          let end = i + 1;
          if (category) while (end < items.length && keyFor('mission', first) === keyFor('mission', items[end]) && category === routine(items[end])) end++;
          const group = items.slice(i, end);
          i = end;
          if (group.length === 1) { parent.append(eventRow(first)); continue; }
          const disclosure = node('details', 'reader-event-group');
          const key = keyFor('event', first) + ':group';
          const summary = node('summary', '', group.length + ' ' + category);
          summary.dataset.readerKey = key;
          if (group.some(event => event.relative === 'current')) summary.append(node('span', 'reader-relative', 'Replay position'));
          const last = group.at(-1);
          const start = clock(last.time), finish = clock(first.time);
          const bounds = start === finish ? start : start + ' – ' + finish;
          summary.append(node('small', '', bounds), node('span', 'reader-show-events', 'Show events'), node('span', 'reader-hide-events', 'Hide events'));
          disclosure.append(summary, ...group.map(eventRow));
          disclosure.open = expanded.has(key) || group.some(event => keyFor('event', event) === activeKey);
          disclosure.addEventListener('toggle', () => {
            if (!disclosure.isConnected) return;
            if (disclosure.open) expanded.add(key); else expanded.delete(key);
          });
          parent.append(disclosure);
        }
      }
      const lanes = new Map();
      for (const event of events) {
        const key = keyFor('mission', event);
        if (!lanes.has(key)) lanes.set(key, []);
        lanes.get(key).push(event);
      }
      for (const items of lanes.values()) {
        const lane = node('section', 'reader-lane');
        const label = node('h3', '', items[0].name);
        label.append(node('small', '', items[0].project));
        const list = node('div', 'reader-lane-events');
        appendEvents(list, items);
        lane.append(label, list);
        surface.append(lane);
      }
      return surface;
    }
    function resourceShare(resource, partial) {
      if (resource.percent !== null) return resource.percent + '%';
      return partial || resource.limit !== null ? 'Unknown' : 'No limit';
    }
    function resourceStatus(ratio) {
      if (ratio === null || ratio < api.warningAt) return '';
      if (ratio > 1) return 'Over limit';
      return ratio === 1 ? 'At limit' : 'Near limit';
    }
    function exactComparison(rows, state) {
      const field = model.resourceFields[state.measure];
      const eq = node('div', 'reader-equivalent'); eq.id = 'readerEquivalent';
      const table = node('table', 'reader-values-table'); table.setAttribute('aria-label', field.label + ' comparison');
      const tr = table.createTHead().insertRow(), tbody = table.createTBody();
      for (const label of [fields.name.label, 'Used', 'Limit', 'Share']) {
        const th = node('th', '', label); th.scope = 'col'; tr.append(th);
      }
      for (const row of rows) {
        const resource = row.resources[state.measure];
        const record = markSelected(tbody.insertRow(), row), name = node('th');
        name.scope = 'row';
        name.append(missionButton(row, 'equivalent'), node('small', 'reader-exact-project', row.project));
        const share = node('td', 'reader-exact-share');
        share.append(node('strong', '', resourceShare(resource, row.partial)));
        const status = resourceStatus(resource.ratio);
        if (status) share.append(node('small', 'reader-budget-state', status));
        const limit = resource.limit === null ? (row.partial ? 'Unknown' : 'No limit') : resource.limitText;
        record.append(name, node('td', 'reader-exact-used', resource.usedText), node('td', 'reader-exact-limit', limit), share);
      }
      eq.append(table);
      return eq;
    }
    function compareFor(rows, state) {
      if (compareMode === 'table') return exactComparison(rows, state);
      const chart = node('section', 'reader-chart');
      const field = model.resourceFields[state.measure];
      chart.setAttribute('aria-label', field.label + ' usage chart');
      const largest = data.reduce((max, row) => Math.max(max, row.resources[state.measure].ratio ?? 0), 1);
      const max = largest > 2 ? Math.ceil(largest * 2) / 2 : Math.ceil(largest * 100) / 100;
      chart.style.setProperty('--resource-cap', (100 / max) + '%');
      const scale = node('div', 'reader-resource-scale');
      const axis = node('div', 'reader-cap-axis');
      axis.append(node('span', '', '100% limit'));
      scale.append(node('span', 'reader-scale-label', 'Mission'), axis, node('span', 'reader-scale-label', 'Usage / limit'));
      const list = node('div', 'reader-budgets');
      const guide = node('div', 'reader-chart-guide'); guide.setAttribute('aria-hidden', 'true');
      guide.append(node('i'));
      list.append(guide);
      chart.append(scale, list);
      for (const row of rows) {
        const resource = row.resources[state.measure], item = markSelected(node('div', 'reader-budget'), row);
        const identity = node('div', 'reader-identity'); identity.append(missionButton(row), node('small', '', row.project));
        const compact = field.compact || field.format;
        const used = resource.used === null ? resource.usedText : compact(resource.used);
        const cap = resource.limit === null ? resource.limitText : compact(resource.limit);
        const reading = node('div', 'reader-budget-reading');
        const value = node('span', 'reader-value');
        value.append(node('strong', '', resourceShare(resource, row.partial)));
        const amount = resource.ratio !== null ? used + ' of ' + cap :
          resource.used !== null ? 'Used ' + used : resource.limit !== null ? 'Limit ' + cap : '';
        if (amount) value.append(node('small', 'reader-resource-amount', amount));
        reading.appendChild(value);
        const status = resourceStatus(resource.ratio);
        if (status) {
          item.classList.add(resource.ratio > 1 ? 'reader-over' : 'reader-near');
          const flag = node('small', 'reader-budget-state', status);
          if (resource.ratio > 1) {
            const over = resource.used - resource.limit;
            const amount = state.measure === 'usd' ? field.format(Math.round(over * 100) / 100) : compact(over);
            flag.append(node('span', 'reader-over-amount', ' · ' + (state.measure === 'usd' && over < .01 ? '<$0.01' : '+' + amount)));
          }
          reading.appendChild(flag);
        }
        const bar = node('div', 'reader-bar'); bar.setAttribute('aria-hidden', 'true');
        if (resource.ratio != null) {
          const fill = node('i', 'reader-bar-fill');
          fill.style.width = (Math.min(resource.ratio, 1) / max * 100) + '%';
          bar.appendChild(fill);
          if (resource.ratio > 1) {
            const excess = node('i', 'reader-bar-excess');
            excess.style.left = 'var(--resource-cap)';
            excess.style.width = ((resource.ratio - 1) / max * 100) + '%';
            bar.appendChild(excess);
          }
        } else bar.classList.add('reader-unknown');
        item.append(identity, reading, bar); list.append(item);
      }
      return chart;
    }
    function render() {
      const state = api.state(), isTable = state.display === 'table', limit = size();
      page = Math.max(0, Math.min(page, Math.ceil(data.length / limit) - 1)); renderedPage = page;
      const first = page * limit, rows = data.slice(first, first + limit);
      const noun = state.display === 'timeline' ? 'event' : 'mission';
      const total = data.length + ' ' + noun + (data.length === 1 ? '' : 's');
      const label = state.unavailable ? 'Recording unavailable' :
        ((isTable || state.display === 'compare') ? (state.scope === 'coven' ? 'Coven' : state.project) + ' · ' : '') + total;
      const countLabel = state.display === 'timeline' && decisionsOnly && !state.unavailable
        ? data.length + ' of ' + timelineTotal + ' events' : label;
      if (count.textContent !== countLabel) count.textContent = countLabel;
      const paged = data.length > limit;
      pager.hidden = !paged;
      previous.hidden = next.hidden = !paged;
      previous.disabled = !page; next.disabled = first + rows.length >= data.length;
      range.textContent = paged ? 'Showing ' + (first + 1) + '–' + (first + rows.length) + ' of ' + total : total;
      const focused = document.activeElement, key = focused?.dataset.readerKey, offset = scroll.scrollTop;
      // Read native disclosure state before rebuilding, including changes whose toggle event is still pending.
      for (const details of results.querySelectorAll('.reader-facts')) {
        const disclosureKey = details.firstElementChild.dataset.readerKey;
        if (details.open) expanded.add(disclosureKey); else expanded.delete(disclosureKey);
      }
      // Capture focus before hiding the controls at the breakpoint.
      const layoutChanged = work.hasAttribute('data-compact') !== compact;
      const rowDisclosure = layoutChanged && !compact ? focused?.closest('.reader-facts') : null;
      const missionKey = rowDisclosure?.parentElement.querySelector('.reader-mission').dataset.readerKey;
      const headingKey = layoutChanged && !compact && sortGroup.contains(focused) ? JSON.stringify(['sort', state.sort]) : null;
      const focusCompactSort = layoutChanged && compact && focused?.dataset.readerSort && !primary.has(focused.dataset.readerSort);
      work.toggleAttribute('data-compact', compact);
      clear.hidden = isTable && !rows.length;
      if (!rows.length) {
        const filtering = state.search || state.owner || (isTable && (state.attentionOnly || filterKeys.some(key => state[key])));
        const empty = node('div', 'reader-empty');
        const text = state.unavailable ? 'Recording unavailable' : state.display === 'timeline' && decisionsOnly && timelineTotal ? 'No decisions in these events.' : filtering ? 'No matching ' + noun + 's' :
          state.display === 'timeline' ? 'No events recorded for these missions.' :
          state.scope === 'coven' ? 'No missions at this replay position.' : 'No missions in this Project at this replay position.';
        empty.append(node('strong', '', text));
        if (state.unavailable) empty.append(node('p', '', state.unavailable), button('', 'Recover recording', api.recover));
        else if (filtering) empty.append(button('', 'Clear filters', resetFilters));
        else if (isTable && state.scope !== 'coven') empty.append(button('', 'View all Projects', api.overview));
        results.replaceChildren(empty);
      } else {
        results.replaceChildren(isTable ? tableFor(rows, state) : state.display === 'timeline' ? timelineFor(rows) : compareFor(rows, state));
      }
      if (focusCompactSort) sort.el.focus({preventScroll: true});
      else if (key || headingKey) {
        const restored = focusKey(missionKey || headingKey || key);
        if (!restored && isTable) search.focus({preventScroll: true});
      }
      scroll.scrollTop = offset;
      syncPlayhead();
    }
    function goPage(newPage) {
      page = newPage; render(); scroll.scrollTop = 0;
      const first = results.querySelector('.reader-mission,.reader-event');
      first?.focus({preventScroll: true});
    }
    function focusKey(key) {
      const target = Array.from(results.querySelectorAll('[data-reader-key]')).find(el => el.dataset.readerKey === key);
      if (!target || target.closest('[inert]')) return false;
      if (target.closest('.reader-event-group .reader-event')) target.closest('details').open = true;
      target.focus({preventScroll: true});
      return document.activeElement === target;
    }
    function restoreFocus(key, offset) {
      if (work.hidden || !key) return false;
      let parts;
      try { parts = JSON.parse(key); } catch { return false; }
      if (!Array.isArray(parts)) return false;
      const [kind, project, id, position] = parts;
      const at = data.findIndex(row => row.project === project && row.id === id && (kind !== 'event' || row.position === position));
      if (at >= 0 && Math.floor(at / size()) !== page) { page = Math.floor(at / size()); render(); }
      let restored = focusKey(key);
      if (!restored && kind === 'requests') restored = focusKey(keyFor('mission', {project, id}));
      if (!restored && lastView === 'table') search.focus({preventScroll: true});
      if (Number.isFinite(offset)) {
        // Replay can change the page height while the sheet is open. Keep the last row's reading position.
        if (restored && lastView === 'timeline') {
          inner.style.removeProperty('--reader-return-space');
          const missing = offset - (scroll.scrollHeight - scroll.clientHeight);
          if (missing > 0) inner.style.setProperty('--reader-return-space', Math.min(missing, scroll.clientHeight) + 'px');
        }
        scroll.scrollTop = offset;
      }
      return restored;
    }
    function syncFilters(state, rows, attentionTotal) {
      const projects = api.projectNames().sort((a, b) => a.localeCompare(b));
      project.control.hidden = state.scope !== 'coven';
      project.update(projects, state.projectFilter);
      const options = [...new Map(rows.filter(row => row.leadKey).map(row => [row.leadKey, row.lead])).entries()]
        .sort((a, b) => a[1].localeCompare(b[1]));
      if (state.leadFilter && !options.some(([key]) => key === state.leadFilter)) options.push([state.leadFilter, state.leadFilter]);
      const signature = JSON.stringify(options);
      if (leadOptions !== signature) {
        leadOptions = signature;
        leads.el.replaceChildren(...[['', 'All'], ...options].map(([key, label]) => {
          const option = node('option', '', label); option.value = key; return option;
        }));
      }
      leads.el.value = state.leadFilter;
      status.el.value = state.stateFilter;
      allMissions.setAttribute('aria-pressed', String(!state.attentionOnly));
      needsAttention.setAttribute('aria-pressed', String(state.attentionOnly));
      attentionCount.style.minInlineSize = Math.max(2, String(rows.length).length) + 'ch';
      attentionCount.textContent = state.unavailable ? '' : String(attentionTotal);
      const active = [
        ['projectFilter', 'Project', state.projectFilter],
        ['stateFilter', 'State', status.el.selectedOptions[0]?.text],
        ['leadFilter', 'Lead', leads.el.selectedOptions[0]?.text],
      ].filter(([key]) => state[key]);
      filterCount.textContent = active.length ? String(active.length) : '';
      const identity = JSON.stringify(active);
      if (chipSignature !== identity) {
        chipSignature = identity;
        chips.replaceChildren(...active.map(([key, label, value]) => {
          const chip = button('', label + ' · ' + (value || state[key]) + ' ×', () => {
            search.focus(); api.change({[key]: ''});
          });
          chip.setAttribute('aria-label', 'Remove ' + label + ' filter: ' + (value || state[key]));
          return chip;
        }));
      }
      chips.hidden = !active.length;
    }
    function update() {
      const state = api.state(), isMap = state.display === 'map';
      placeControl();
      if (lastView !== state.display) {
        for (const tab of tabs) {
          const selected = tab.dataset.view === state.display;
          tab.setAttribute('aria-selected', String(selected));
          tab.tabIndex = selected ? 0 : -1;
        }
        const active = 'reader-view-' + state.display;
        work.setAttribute('aria-labelledby', active);
        if (isMap) { stage.setAttribute('role', 'tabpanel'); stage.setAttribute('aria-labelledby', active); }
        else { stage.removeAttribute('role'); stage.removeAttribute('aria-labelledby'); }
      }
      if (lastView !== state.display) {
        document.body.dataset.readerDisplay = state.display;
        work.hidden = isMap; svg.toggleAttribute('inert', !isMap);
        if (isMap) mapLauncherHome.after(launcher);
        else heading.append(launcher);
        stage.tabIndex = isMap ? mapTabIndex : -1;
        page = 0; renderedPage = -1; activeKey = null; scroll.scrollTop = 0;
        lastView = state.display;
      }
      if (isMap) return;
      const isTable = state.display === 'table';
      const rows = api.rows(), events = state.display === 'timeline' ? api.events() : null;
      const query = JSON.stringify([state.display, state.scope, state.scope === 'coven' ? null : state.project,
        state.search, state.owner, state.sort, state.descending, state.measure, state.display === 'timeline' && decisionsOnly,
        ...(isTable ? [...filterKeys.map(key => state[key]), state.attentionOnly] : [])]);
      const identity = JSON.stringify([compact, state.selected, state.unavailable, isTable ? api.projectNames() : null]);
      if (rows === lastRows && events === lastEvents && query === lastQuery && identity === renderIdentity && page === renderedPage) return;
      let readingAnchor;
      if (events && events !== lastEvents && query === lastQuery && scroll.scrollTop > 0) {
        const top = scroll.getBoundingClientRect().top;
        for (const row of results.querySelectorAll('.reader-event, .reader-event-group > summary')) {
          const box = row.getBoundingClientRect();
          if (box.height && box.bottom > top) {
            readingAnchor = {key: row.dataset.readerKey, top: box.top};
            break;
          }
        }
      }
      if (query !== lastQuery) { page = 0; scroll.scrollTop = 0; inner.style.removeProperty('--reader-return-space'); }
      const field = state.display === 'compare' ? state.measure : state.sort;
      const scoped = state.owner ? rows.filter(row => row.owners.includes(state.owner)) : rows;
      const eligible = isTable ? scoped.filter(row => model.matchesFilters(row, state)) : scoped;
      const matches = model.query(eligible, {search: state.search, sort: field, triage: isTable,
        direction: state.display === 'compare' ? ranking.el.value : state.descending ? 'desc' : 'asc'});
      if (events && (state.search || state.owner)) {
        const allowed = new Set(matches.map(row => keyFor('mission', row)));
        // Closed and renamed missions can still be found by their recorded identity.
        const historical = state.owner ? null : new Set(model.query(events, {search: state.search, sort: 'name'}));
        data = events.filter(event => allowed.has(keyFor('mission', event)) || historical?.has(event));
      } else data = events || (isTable && state.attentionOnly ? matches.filter(model.attention) : matches);
      timelineTools.hidden = !events;
      playhead.hidden = true;
      if (events) {
        timelineTotal = data.length;
        cursorEvent = data.find(event => event.relative === 'current');
        if (decisionsOnly) data = data.filter(event => decisionSignals[event.type]);
        allEvents.setAttribute('aria-pressed', String(!decisionsOnly));
        decisions.setAttribute('aria-pressed', String(decisionsOnly));
      }
      if (state.unavailable) { data = []; cursorEvent = null; }
      lastRows = rows; lastEvents = events; lastQuery = query; renderIdentity = identity;
      title.textContent = {table: 'Missions', timeline: 'Mission timeline', compare: ({usd: 'Budget usage', tokens: 'Token usage', minutes: 'Time usage'})[state.measure]}[state.display];
      tabsFilter.hidden = filters.hidden = filterToggle.hidden = !isTable;
      if (isTable) syncFilters(state, rows, matches.filter(model.attention).length);
      else chips.hidden = true;
      work.dataset.view = state.display;
      search.placeholder = isTable || compact ? 'Search' : 'Search missions';
      if (search.value !== state.search) search.value = state.search || '';
      sortGroup.hidden = state.display !== 'table'; sort.el.value = state.sort;
      direction.textContent = state.descending ? '↓' : '↑';
      direction.setAttribute('aria-label', 'Sort ' + (state.descending ? 'ascending' : 'descending'));
      compareTools.hidden = measure.hidden = state.display !== 'compare';
      for (const input of measureOptions) input.checked = input.value === state.measure;
      const selected = state.selected && rows.find(row => row.id === state.selected.id && row.project === state.selected.project);
      const reasons = [];
      if (selected && state.owner && !selected.owners.includes(state.owner)) reasons.push('the familiar filter for ' + state.owner);
      if (selected && state.search && !model.query([selected], {search: state.search, triage: isTable}).length) reasons.push('the search “' + state.search + '”');
      if (isTable && selected && (!model.matchesFilters(selected, state) || (state.attentionOnly && !model.attention(selected)))) reasons.push('the active mission filters');
      notice.hidden = !state.search && !state.owner && !(isTable && (state.attentionOnly || filterKeys.some(key => state[key])));
      noticeText.textContent = reasons.length ? 'The selected mission is hidden by ' + reasons.join(' and ') + '.' : state.owner ? 'Missions for ' + state.owner : '';
      if (readingAnchor) {
        const anchor = readingAnchor.key.replace(/:group$/, '');
        const index = data.findIndex(event => keyFor('event', event) === anchor);
        if (index >= 0) page = Math.floor(index / size());
      }
      render();
      if (readingAnchor) {
        const row = [...results.querySelectorAll('[data-reader-key]')].find(el => el.dataset.readerKey === readingAnchor.key);
        if (row?.getClientRects().length) scroll.scrollTop += row.getBoundingClientRect().top - readingAnchor.top;
      }
    }
    const resize = new ResizeObserver(([entry]) => {
      const nextCompact = entry.contentRect.width <= 650;
      if (!work.hidden && compact !== nextCompact) { compact = nextCompact; update(); }
    });
    scroll.after(playhead);
    resize.observe(work);
    update();
    return {update, restoreFocus, capture};
  }
  window.CovenReaderViews = {mount};
})();
