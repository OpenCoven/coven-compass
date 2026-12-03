// Workspace views share mission identity, replay data and the existing inspector.
(function () {
  'use strict';

  const pageSize = 40;
  const views = {map: 'Map', table: 'Table', timeline: 'Timeline', compare: 'Compare'};
  const measures = ['usd', 'tokens', 'minutes'];
  const primary = new Set(['name', 'state', 'needs']);
  const clock = new Intl.DateTimeFormat(undefined, {hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false});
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
    const display = select('readerDisplay', 'View', Object.entries(views));
    display.wrap.classList.add('reader-display');
    const work = node('section', 'reader-workspace');
    work.id = 'readerWorkspace'; work.hidden = true;
    work.setAttribute('aria-labelledby', 'readerTitle');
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
    const measure = select('readerMeasure', 'Resource', measures.map(key => [key, model.resourceFields[key].label]));
    controls.append(searchLabel, sortGroup, measure.wrap);
    const notice = node('div', 'reader-filter-notice'); notice.id = 'readerFilterNotice';
    const noticeText = node('span'); noticeText.setAttribute('role', 'status');
    const clear = button('', 'Clear filters', () => { search.focus(); api.change({search: '', owner: null}); }); clear.id = 'readerClear';
    notice.append(noticeText, clear);
    const results = node('div', 'reader-results');
    const pager = node('nav', 'reader-pager'); pager.setAttribute('aria-label', 'Result pages');
    const previous = button('', 'Previous', () => goPage(page - 1));
    const next = button('', 'Next', () => goPage(page + 1));
    const range = node('span'); pager.append(previous, range, next);
    inner.append(heading, controls, notice, results, pager); scroll.append(inner); work.append(scroll);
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
        document.getElementById('atlasMobileView').textContent = 'Camera';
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
        if (project.nextElementSibling !== display.wrap) project.after(display.wrap);
      } else if (headerNav.nextElementSibling !== display.wrap) {
        headerNav.after(display.wrap);
      }
    }
    mobileQuery.addEventListener('change', placeControl);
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
    display.el.addEventListener('change', () => {
      const origin = capture();
      if (lastView && lastView !== 'map') api.remember(origin.key, origin.scroll);
      api.change({display: display.el.value});
    });
    search.addEventListener('input', () => api.change({search: search.value}));
    sort.el.addEventListener('change', () => changeSort(sort.el.value));
    measure.el.addEventListener('change', () => api.change({measure: measure.el.value}));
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
      for (const event of events) {
        let parent = surface;
        if (!compact) {
          const key = keyFor('mission', event);
          if (!lanes.has(key)) {
            const lane = node('section', 'reader-lane'), label = node('h3', '', event.name);
            label.append(node('small', '', event.project));
            const list = node('div', 'reader-lane-events');
            lane.append(label, list); surface.append(lane); lanes.set(key, list);
          }
          parent = lanes.get(key);
        }
        const el = markSelected(button('reader-event', '', () => open('event', event)), event);
        const stamp = event.time ?? event.t;
        const time = node('span', 'reader-time');
        const when = typeof stamp === 'number' && Number.isFinite(stamp) ? clock.format(stamp) : stamp;
        const relative = {current: 'At cursor', later: 'After cursor'}[event.relative];
        time.append(node('span', '', when), node('small', 'reader-relative', relative));
        if (relative) el.dataset.cursor = event.relative;
        el.dataset.position = String(event.position);
        el.dataset.readerKey = keyFor('event', event);
        const body = node('span', 'reader-event-body');
        body.append(node('b', '', event.label));
        if (compact) body.append(node('small', '', event.name + ' · ' + event.project));
        if (event.detail) body.append(node('small', '', event.detail));
        el.append(time, body, node('small', 'reader-position', '#' + event.position));
        el.setAttribute('aria-label', [event.name, event.project, event.label, event.detail, when, relative, 'event ' + event.position].filter(Boolean).join(', '));
        parent.append(el);
      }
      return surface;
    }
    function compareFor(rows, state) {
      const surface = node('div', 'reader-comparison');
      const list = node('div', 'reader-budgets');
      // A common scale preserves differences above the limit, including across pages.
      const max = Math.max(1, data.reduce((largest, row) => Math.max(largest, row.resources[state.measure].ratio ?? 0), 0));
      const eq = node('details', 'reader-equivalent'); eq.id = 'readerEquivalent'; eq.open = equivalentOpen;
      const summary = node('summary', '', 'Table equivalent'); summary.dataset.readerKey = '["equivalent-summary"]';
      eq.append(summary);
      eq.addEventListener('toggle', () => { if (eq.isConnected) equivalentOpen = eq.open; });
      const table = node('table', 'reader-values-table'); table.setAttribute('aria-label', model.resourceFields[state.measure].label + ' comparison');
      const tr = table.createTHead().insertRow(), tbody = table.createTBody();
      for (const label of [fields.name.label, fields.project.label, model.resourceFields[state.measure].label]) {
        const th = node('th', '', label); th.scope = 'col'; tr.append(th);
      }
      for (const row of rows) {
        const resource = row.resources[state.measure], item = markSelected(node('div', 'reader-budget'), row);
        const identity = node('div', 'reader-identity'); identity.append(missionButton(row), node('small', '', row.project));
        const value = node('span', 'reader-value', resource.text);
        const bar = node('div', 'reader-bar'); bar.setAttribute('aria-hidden', 'true');
        if (resource.ratio != null) {
          const fill = node('i'), limit = node('i', 'reader-limit');
          fill.style.width = (resource.ratio / max * 100) + '%';
          limit.style.left = (100 / max) + '%';
          bar.append(fill, limit);
          if (resource.ratio > 1) item.classList.add('reader-over');
        } else bar.classList.add('reader-unknown');
        item.append(identity, value, bar); list.append(item);
        const record = markSelected(tbody.insertRow(), row), name = node('th'); name.scope = 'row'; name.append(missionButton(row, 'equivalent'));
        record.append(name, node('td', '', row.project), node('td', 'reader-value', resource.text));
      }
      eq.append(table); surface.append(list, eq);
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
      if (target.closest('#readerEquivalent tbody')) target.closest('details').open = true;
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
      display.el.value = state.display;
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
      measure.wrap.hidden = state.display !== 'compare'; measure.el.value = state.measure;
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
