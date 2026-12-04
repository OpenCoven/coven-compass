// Workspace views share mission identity, replay data and the existing inspector.
(function () {
  'use strict';

  const pageSize = 40;
  const views = {map: 'Map', table: 'Table', timeline: 'Timeline', compare: 'Compare'};
  const measures = ['usd', 'tokens', 'minutes'];
  const primary = new Set(['name', 'state', 'needs']);
  const {time: clock} = window.CovenEventPresentation;
  const viewIcons = {
    map: 'M3 4l5-2 6 2 5-2v14l-5 2-6-2-5 2zM8 2v14m6-12v14',
    table: 'M3 4h14v12H3zm0 4h14M3 12h14M8 4v12',
    timeline: 'M6 3v14M4 5h4M4 10h4M4 15h4M11 5h6m-6 5h4m-4 5h6',
    compare: 'M4 16h12M5 12h3V7H5zm7 0h3V3h-3z'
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

  function mount(api) {
    const model = window.CovenReaderModel, fields = model.fields, columns = Object.keys(fields);
    const headerNav = document.querySelector('#atlasHeader .atlas-nav');
    const stage = document.getElementById('stage'), svg = document.getElementById('plan');
    const mapTabIndex = stage.tabIndex;
    const launcher = document.getElementById('launcher');
    const mapLauncherHome = document.createComment('Map Psyche launcher');
    launcher.before(mapLauncherHome);
    const display = node('div', 'reader-display');
    display.id = 'readerDisplay';
    display.setAttribute('role', 'tablist');
    display.setAttribute('aria-label', 'Workspace view');
    const tabs = Object.entries(views).map(([key, label]) => {
      const tab = button('reader-view-tab', '', () => {
        if (lastView === key) return;
        const origin = capture();
        if (lastView && lastView !== 'map') api.remember(origin.key, origin.scroll);
        api.change({display: key});
        tab.focus({preventScroll: true});
      });
      tab.dataset.view = key;
      tab.id = 'reader-view-' + key;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-label', label);
      tab.setAttribute('aria-controls', key === 'map' ? 'stage' : 'readerWorkspace');
      // Geometry is fixed UI artwork and contains no recording data.
      tab.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + viewIcons[key] + '"/></svg>';
      tab.append(node('span', 'reader-view-label', label));
      display.append(tab);
      return tab;
    });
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
    controls.append(searchLabel, sortGroup, measure);
    const notice = node('div', 'reader-filter-notice'); notice.id = 'readerFilterNotice';
    const noticeText = node('span'); noticeText.setAttribute('role', 'status');
    const clear = button('', 'Clear filters', () => { search.focus(); api.change({search: '', owner: null}); }); clear.id = 'readerClear';
    notice.append(noticeText, clear);
    const results = node('div', 'reader-results');
    const pager = node('nav', 'reader-pager'); pager.setAttribute('aria-label', 'Result pages');
    const previous = button('', 'Previous', () => goPage(page - 1));
    const next = button('', 'Next', () => goPage(page + 1));
    const range = node('span'); pager.append(previous, range, next);
    inner.append(heading, controls, notice, results, pager); scroll.append(inner); work.append(scroll, eventPane);
    document.querySelector('.plan-body').append(work);

    let page = 0, data = [], lastRows, lastEvents, lastQuery, lastView;
    let compact = false, equivalentOpen = false, renderedPage = -1, renderIdentity = '', activeKey = null;
    const expanded = new Set();
    const mobileQuery = matchMedia('(max-width: 759px)');
    function placeControl() {
      const mobileScope = document.getElementById('atlasMobileMap');
      if (mobileScope && mobileScope.textContent !== 'Coven') {
        mobileScope.textContent = 'Coven';
        mobileScope.setAttribute('aria-label', 'Show Coven scope');
        const tools = [
          ['atlasMobileMissions', 'Missions', 'M4 4h12v12H4zm3 4h6m-6 4h6'],
          ['atlasMobileActivity', 'Activity', 'M2 10h4l2-6 3 12 2-6h5'],
          ['atlasMobileView', 'Camera', 'M3 7V3h4m6 0h4v4m0 6v4h-4m-6 0H3v-4']
        ];
        for (const [id, name, path] of tools) {
          const control = document.getElementById(id);
          const glyph = node('span', 'reader-mobile-tool-icon');
          glyph.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + path + '"/></svg>';
          control.replaceChildren(glyph, node('span', 'reader-mobile-tool-label', name));
          control.title = name;
        }
      }
      if (mobileQuery.matches && mobileScope) {
        let project = document.getElementById('readerMobileProject');
        if (!project) {
          project = button('', 'Project', () => document.getElementById('atlasProject').click());
          project.id = 'readerMobileProject';
          mobileScope.after(project);
        }
        const isCoven = api.state().scope === 'coven';
        project.setAttribute('aria-pressed', String(!isCoven));
        mobileScope.setAttribute('aria-pressed', String(isCoven));
        if (innerWidth < 600 && project.nextElementSibling !== display) project.after(display);
      }
      if ((!mobileQuery.matches || innerWidth >= 600) && headerNav.nextElementSibling !== display) {
        headerNav.after(display);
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
      if (kind === 'event') api.openEvent(row);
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
      const item = node('span', 'reader-lead', fields.lead.text(row));
      if (row.leadColor) item.style.setProperty('--reader-familiar', row.leadColor);
      return item;
    }
    function markSelected(el, row) {
      const selected = api.state().selected;
      if (selected && row.project === selected.project && row.id === selected.id) el.classList.add('reader-selected');
      return identify(el, row);
    }
    function facts(row) {
      const details = node('details', 'reader-facts');
      const summary = node('summary', '', 'Details');
      summary.setAttribute('aria-label', 'Details for ' + row.name);
      const dl = node('dl');
      for (const key of columns.filter(key => !primary.has(key))) {
        const dd = node('dd');
        dd.append(key === 'lead' ? lead(row) : fields[key].text(row));
        dl.append(node('dt', '', fields[key].label), dd);
      }
      const key = keyFor('facts', row); summary.dataset.readerKey = key;
      details.open = expanded.has(key);
      details.addEventListener('toggle', () => {
        if (!details.isConnected) return;
        if (details.open) expanded.add(key); else expanded.delete(key);
      });
      details.append(summary, dl);
      return details;
    }
    function tableFor(rows, state) {
      const table = node('table', 'reader-table'); table.setAttribute('aria-label', 'Mission attention');
      const head = table.createTHead().insertRow(), body = table.createTBody();
      for (const key of columns) {
        const th = node('th'); th.scope = 'col'; th.dataset.field = key;
        if (key === state.sort) th.setAttribute('aria-sort', state.descending ? 'descending' : 'ascending');
        const action = button('reader-column', compact && key === 'needs' ? 'Requests' : fields[key].label, () => changeSort(key));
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
            if (compact) cell.append(facts(row));
          } else if (key === 'lead') cell.append(lead(row));
          else {
            const value = node('span', 'reader-' + key, fields[key].text(row));
            if (key === 'needs' && row.needs > 0) value.classList.add('reader-pending');
            cell.append(value);
          }
          tr.append(cell);
        }
      }
      return table;
    }
    function timelineFor(events) {
      const surface = node('div', compact ? 'reader-chronology' : 'reader-lanes');
      const lanes = new Map();
      const routine = event => {
        if (event.relative === 'current') return '';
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
        const title = event.headline || event.label;
        const label = node('b', '', title);
        const signal = eventSignals[event.category];
        if (signal) {
          const glyph = node('span', 'reader-event-icon');
          glyph.title = signal[0];
          glyph.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + signal[1] + '"/></svg>';
          label.prepend(glyph);
        }
        body.append(label);
        if (compact) body.append(node('small', '', event.name + ' · ' + event.project));
        if (event.detail && event.detail !== title && event.headline === event.label) body.append(node('small', '', event.detail));
        el.append(time, body);
        if (event.tied) el.append(node('small', 'reader-position', '#' + event.position));
        el.setAttribute('aria-label', [event.name, event.project, signal?.[0], title, when, relative, 'event ' + event.position].filter(Boolean).join(', '));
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
          const last = group.at(-1);
          const bounds = clock(last.time) + ' – ' + clock(first.time);
          summary.append(node('small', '', compact ? first.name + ' · ' + bounds : bounds));
          disclosure.append(summary, ...group.map(eventRow));
          disclosure.open = expanded.has(key) || group.some(event => keyFor('event', event) === activeKey);
          disclosure.addEventListener('toggle', () => {
            if (!disclosure.isConnected) return;
            if (disclosure.open) expanded.add(key); else expanded.delete(key);
          });
          parent.append(disclosure);
        }
      }
      if (compact) appendEvents(surface, events);
      else {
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
      }
      return surface;
    }
    function compareFor(rows, state) {
      const surface = node('div', 'reader-comparison'), chart = node('section', 'reader-chart');
      const field = model.resourceFields[state.measure];
      const heading = node('div', 'reader-chart-head'), title = node('h3', '', field.label + ' by share of limit');
      title.id = 'readerChartTitle';
      chart.setAttribute('aria-labelledby', title.id);
      // The entire filtered set determines the scale, including rows on other pages.
      const ratios = data.map(row => row.resources[state.measure].ratio);
      const largest = ratios.reduce((max, ratio) => Math.max(max, ratio ?? 0), 1);
      const max = largest > 2 ? Math.ceil(largest * 2) / 2 : Math.ceil(largest * 100) / 100;
      const overCount = ratios.filter(ratio => ratio > 1).length;
      const legend = node('div', 'reader-chart-legend');
      legend.appendChild(node('span', 'reader-chart-key', '100% limit'));
      if (overCount) legend.appendChild(node('span', 'reader-chart-over-count', overCount + ' over limit'));
      heading.append(title, legend);
      const scale = node('div', 'reader-chart-scale');
      scale.setAttribute('aria-hidden', 'true');
      scale.append(node('span', '', '0%'), node('span', '', Math.round(max * 100) + '%'));
      const list = node('div', 'reader-budgets');
      chart.append(heading, scale, list);
      const eq = node('details', 'reader-equivalent'); eq.id = 'readerEquivalent'; eq.open = equivalentOpen;
      const summary = node('summary'); summary.dataset.readerKey = '["equivalent-summary"]';
      summary.append(node('span', '', 'Exact values'), node('span', 'disclosure-preview', rows.length + (rows.length === 1 ? ' mission' : ' missions')));
      eq.append(summary);
      eq.addEventListener('toggle', () => { if (eq.isConnected) equivalentOpen = eq.open; });
      const table = node('table', 'reader-values-table'); table.setAttribute('aria-label', field.label + ' comparison');
      const tr = table.createTHead().insertRow(), tbody = table.createTBody();
      for (const label of [fields.name.label, 'Used', 'Limit', 'Share']) {
        const th = node('th', '', label); th.scope = 'col'; tr.append(th);
      }
      for (const row of rows) {
        const resource = row.resources[state.measure], item = markSelected(node('div', 'reader-budget'), row);
        const identity = node('div', 'reader-identity'); identity.append(missionButton(row), node('small', '', row.project));
        const compact = field.compact || field.format;
        const used = resource.used === null ? resource.usedText : compact(resource.used);
        const cap = resource.limit === null ? resource.limitText : compact(resource.limit);
        const reading = node('div', 'reader-budget-reading');
        const value = node('span', 'reader-value');
        value.append(used + ' / ' + cap);
        if (resource.percent !== null) value.append(' · ', node('strong', '', resource.percent + '%'));
        reading.appendChild(value);
        const status = resource.ratio == null ? '' : resource.ratio > 1 ? 'Over limit' :
          resource.ratio === 1 ? 'At limit' : resource.ratio >= api.warningAt ? 'Near limit' : '';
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
          const fill = node('i', 'reader-bar-fill'), limit = node('i', 'reader-limit');
          fill.style.width = (Math.min(resource.ratio, 1) / max * 100) + '%';
          limit.style.left = (100 / max) + '%';
          bar.appendChild(fill);
          if (resource.ratio > 1) {
            const excess = node('i', 'reader-bar-excess');
            excess.style.left = limit.style.left;
            excess.style.width = ((resource.ratio - 1) / max * 100) + '%';
            bar.appendChild(excess);
          }
          bar.appendChild(limit);
        } else bar.classList.add('reader-unknown');
        item.append(identity, reading, bar); list.append(item);
        const record = markSelected(tbody.insertRow(), row), name = node('th');
        name.scope = 'row';
        name.append(missionButton(row, 'equivalent'), node('small', 'reader-exact-project', row.project));
        record.append(name, node('td', 'reader-exact-used', resource.usedText), node('td', 'reader-exact-limit', resource.limitText),
          node('td', 'reader-exact-share', resource.percent === null ? 'Unknown' : resource.percent + '%'));
      }
      eq.append(table); surface.append(chart, eq);
      return surface;
    }
    function render() {
      const state = api.state();
      page = Math.max(0, Math.min(page, Math.ceil(data.length / pageSize) - 1)); renderedPage = page;
      const first = page * pageSize, rows = data.slice(first, first + pageSize);
      const noun = state.display === 'timeline' ? 'event' : 'mission';
      count.textContent = data.length + ' ' + noun + (data.length === 1 ? '' : 's');
      pager.hidden = data.length <= pageSize; previous.disabled = !page; next.disabled = first + rows.length >= data.length;
      range.textContent = (first + 1) + '–' + (first + rows.length) + ' of ' + data.length;
      const key = document.activeElement?.dataset.readerKey, offset = scroll.scrollTop;
      if (!rows.length) {
        const empty = state.unavailable || ((state.search || state.owner) ? 'No ' + noun + 's match the active filters.' : state.display === 'timeline' ? 'No events recorded for these missions.' : 'No missions at this replay position.');
        results.replaceChildren(node('p', 'reader-empty', empty));
      } else {
        results.replaceChildren(state.display === 'table' ? tableFor(rows, state) : state.display === 'timeline' ? timelineFor(rows) : compareFor(rows, state));
      }
      if (key) focusKey(key);
      scroll.scrollTop = offset;
    }
    function goPage(newPage) {
      page = newPage; render(); scroll.scrollTop = 0;
      const first = results.querySelector('.reader-mission,.reader-event');
      first?.focus({preventScroll: true});
    }
    function focusKey(key) {
      const target = Array.from(results.querySelectorAll('[data-reader-key]')).find(el => el.dataset.readerKey === key);
      if (!target || target.closest('[inert]')) return false;
      if (target.closest('#readerEquivalent tbody, .reader-event-group .reader-event')) target.closest('details').open = true;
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
      if (at >= 0 && Math.floor(at / pageSize) !== page) { page = Math.floor(at / pageSize); render(); }
      const restored = focusKey(key);
      if (Number.isFinite(offset)) scroll.scrollTop = offset;
      return restored;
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
      const rows = api.rows(), events = state.display === 'timeline' ? api.events() : null;
      const query = JSON.stringify([state.display, state.scope, state.project, state.search, state.owner, state.sort, state.descending, state.measure]);
      const identity = JSON.stringify([compact, state.selected, state.unavailable]);
      if (rows === lastRows && events === lastEvents && query === lastQuery && identity === renderIdentity && page === renderedPage) return;
      if (query !== lastQuery) { page = 0; scroll.scrollTop = 0; }
      const field = state.display === 'compare' ? state.measure : state.sort;
      const scoped = state.owner ? rows.filter(row => row.owners.includes(state.owner)) : rows;
      const matches = model.query(scoped, {search: state.search, sort: field, direction: state.display === 'compare' || state.descending ? 'desc' : 'asc'});
      if (events && (state.search || state.owner)) {
        const allowed = new Set(matches.map(row => keyFor('mission', row)));
        // Closed and renamed missions can still be found by their recorded identity.
        const historical = state.owner ? null : new Set(model.query(events, {search: state.search, sort: 'name'}));
        data = events.filter(event => allowed.has(keyFor('mission', event)) || historical?.has(event));
      } else data = events || matches;
      if (state.unavailable) data = [];
      lastRows = rows; lastEvents = events; lastQuery = query; renderIdentity = identity;
      title.textContent = {table: 'Mission table', timeline: 'Mission timeline', compare: 'Resource comparison'}[state.display];
      work.dataset.view = state.display;
      search.placeholder = compact ? 'Search' : 'Search missions';
      if (search.value !== state.search) search.value = state.search || '';
      sortGroup.hidden = state.display !== 'table'; sort.el.value = state.sort;
      direction.textContent = state.descending ? '↓' : '↑';
      direction.setAttribute('aria-label', 'Sort ' + (state.descending ? 'ascending' : 'descending'));
      measure.hidden = state.display !== 'compare';
      for (const input of measureOptions) input.checked = input.value === state.measure;
      const selected = state.selected && rows.find(row => row.id === state.selected.id && row.project === state.selected.project);
      const reasons = [];
      if (selected && state.owner && !selected.owners.includes(state.owner)) reasons.push('the familiar filter for ' + state.owner);
      if (selected && state.search && !model.query([selected], {search: state.search}).length) reasons.push('the search “' + state.search + '”');
      notice.hidden = !state.search && !state.owner;
      noticeText.textContent = reasons.length ? 'The selected mission is hidden by ' + reasons.join(' and ') + '.' : state.owner ? 'Missions for ' + state.owner : '';
      render();
    }
    const resize = new ResizeObserver(([entry]) => {
      const nextCompact = entry.contentRect.width <= 650;
      if (!work.hidden && compact !== nextCompact) { compact = nextCompact; update(); }
    });
    resize.observe(work);
    update();
    return {update, restoreFocus, capture};
  }
  window.CovenReaderViews = {mount};
})();
