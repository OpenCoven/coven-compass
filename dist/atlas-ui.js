(function () {
  'use strict';
  var api, lastSignature = '', familiarNodes = new Map();
  // The left rail's two lists are drawn by islands (ui/src/islands/left-rail.tsx) from these rows.
  var drawProjects, drawMissions, projectRows = [], projectsDrawn = '', missionsDrawn = '';
  var browseOrigin;
  var missionBrowserUsed = false, missionQuery = '', missionProject = '', missionState = '', missionScroll = 0, sheetScroll = 0, projectQuery = '';
  var $ = function (id) { return document.getElementById(id); };
  function node(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function button(id, text, fn, cls) {
    var b = node('button', cls || 'atlas-button', text);
    b.type = 'button'; if (id) b.id = id;
    b.addEventListener('click', fn); return b;
  }
  var SHIELDED = ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel', 'touchstart', 'touchend', 'keydown'];
  function shield(el) {
    SHIELDED.forEach(function (type) {
      el.addEventListener(type, function (ev) { ev.stopPropagation(); });
    });
  }
  // The same shield for some controls of a React island. It listens on the island's host, where React
  // listens too, so the island still sees the event and nothing above the host does.
  function shieldWithin(host, parts) {
    SHIELDED.forEach(function (type) {
      host.addEventListener(type, function (ev) {
        if (parts.some(function (part) { return part.contains(ev.target); })) ev.stopPropagation();
      });
    });
  }
  // Draw an island's list and keep the keyboard's place in it: a focused row that the new list drops
  // hands focus to the search field, and one that only moved keeps it.
  function drawList(draw, model, drawn, list, search, open) {
    var next = JSON.stringify(model);
    if (next === drawn) return drawn;
    var focused = list.contains(document.activeElement) && document.activeElement;
    draw(model);
    if (focused && !focused.isConnected) { if (open) search.focus({ preventScroll: true }); }
    else if (focused && focused !== document.activeElement) focused.focus({ preventScroll: true });
    return next;
  }
  function listedRow(list, kind, project, id) {
    return Array.prototype.find.call($(list).querySelectorAll(kind), function (row) {
      return row.dataset.project === project && row.dataset.mission === String(id);
    });
  }
  function bindResultKeys(drawer, search, list, close) {
    var searchComposing = false;
    search.addEventListener('compositionstart', function () { searchComposing = true; });
    search.addEventListener('compositionend', function () { searchComposing = false; });
    drawer.addEventListener('keydown', function (ev) {
      if (searchComposing || ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === 'Escape') { ev.preventDefault(); close(true); return; }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(ev.key)) return;
      var rows = Array.from(list.querySelectorAll('button:not([hidden])'));
      var at = rows.indexOf(document.activeElement);
      if (!rows.length || (at < 0 && document.activeElement !== search)) return;
      if (document.activeElement === search && ev.key !== 'ArrowDown') return;
      ev.preventDefault();
      var next = 0;
      if (ev.key === 'End') next = rows.length - 1;
      else if (at >= 0 && ev.key !== 'Home') next = (at + (ev.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
      rows[next].focus();
    });
  }
  function bindProjectCapture() {
    var dialog = node('dialog', 'capture-view');
    dialog.setAttribute('aria-labelledby', 'capture-title');
    var heading = node('h2', '', 'Project capture');
    heading.id = 'capture-title';
    var content = node('div');
    var returning = false;
    function leave() {
      if (!returning && dialog.open) {
        returning = true;
        history.back();
      }
    }
    dialog.append(heading, content, button('', 'Return to map', leave));
    shield(dialog);
    dialog.addEventListener('cancel', function (ev) { ev.preventDefault(); leave(); });
    document.body.append(dialog);
    function sync() {
      if (history.state && history.state.projectCapture) {
        if (dialog.open) return;
        closeBrowse(false);
        window.CovenProjection.renderObservationPicker(document, content);
        dialog.showModal();
      } else if (dialog.open) {
        dialog.close();
        content.replaceChildren();
        if (window.CovenMobileUI) window.CovenMobileUI.sync();
        if (browseOrigin && browseOrigin.isConnected && browseOrigin !== document.body && !browseOrigin.closest('[hidden],[inert]') && browseOrigin.getClientRects().length) {
          browseOrigin.focus({preventScroll: true});
        } else {
          api.focusMapSelection();
        }
      }
      returning = false;
    }
    window.addEventListener('popstate', sync);
    if (history.state && history.state.projectCapture) requestAnimationFrame(sync);
    $('atlasOpenCapture').addEventListener('click', function () {
      history.pushState(Object.assign({}, history.state, {projectCapture: true}), '');
      sync();
    });
  }
  function closeBrowse(restoreFocus) {
    var drawer = $('atlasSidebar');
    if (!drawer || drawer.hidden) return;
    drawer.hidden = true;
    if (window.CovenMobileUI) window.CovenMobileUI.sync();
    document.body.classList.remove('atlas-browse-open');
    $('atlasBrowse').setAttribute('aria-expanded', 'false');
    if (restoreFocus) $('atlasBrowse').focus({ preventScroll: true });
  }
  function setProjectPage(layout, focus) {
    $('atlasProjectDirectory').hidden = layout;
    $('atlasLayoutPage').hidden = !layout;
    $('atlasProjectTools').hidden = layout;
    $('atlasLayoutBack').hidden = !layout;
    $('atlasNewProject').hidden = layout;
    $('atlasProjectBadge').hidden = layout;
    $('atlasProjectsTitle').textContent = layout ? 'Sample layout' : 'Projects';
    if (focus) $(layout ? 'atlasLayoutBack' : 'atlasOpenLayout').focus();
  }
  function dismissBrowse() {
    if (!$('atlasLayoutPage').hidden) setProjectPage(false, true);
    else closeBrowse(true);
  }
  function openBrowse(focusSearch) {
    closeMissions(false);
    var drawer = $('atlasSidebar');
    setProjectPage(false, false);
    drawer.hidden = false;
    if (window.CovenMobileUI) window.CovenMobileUI.activate('atlasSidebar');
    document.body.classList.add('atlas-browse-open');
    $('atlasBrowse').setAttribute('aria-expanded', 'true');
    filterProjects();
    var first = !focusSearch && drawer.querySelector('.atlas-project[data-active="true"]:not([hidden])');
    (first || $('atlasProjectSearch')).focus({ preventScroll: true });
  }
  // #atlasNavigationStatus is the only live region. With {visible: true} the same
  // message is also shown in #atlasNavigationNotice, which is deliberately not a
  // live region, so a screen reader announces it once (#45).
  var noticeTimer = 0, NOTICE_MS = 10000;
  function announce(message, options) {
    var status = $('atlasNavigationStatus');
    if (status && status.textContent !== message) status.textContent = message;
    if (options && options.visible) showNotice(message);
  }
  function showNotice(message) {
    var notice = $('atlasNavigationNotice');
    if (!notice) return;
    $('atlasNavigationNoticeText').textContent = message;
    notice.hidden = false;
    scheduleNoticeDismissal();
  }
  function scheduleNoticeDismissal() {
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(function () { dismissNotice(); }, NOTICE_MS);
  }
  function dismissNotice() {
    clearTimeout(noticeTimer); noticeTimer = 0;
    var notice = $('atlasNavigationNotice');
    if (!notice || notice.hidden) return;
    var hadFocus = notice.contains(document.activeElement);
    notice.hidden = true;
    if (hadFocus) {
      // The scope switch when it is showing, else the first header control that is.
      var next = [$('atlasOverview'), $('atlasProject')].concat(Array.prototype.slice.call(document.querySelectorAll('#atlasHeader button')))
        .find(function (b) { return b && b.getClientRects().length; });
      if (next) next.focus({ preventScroll: true });
    }
  }
  function buildNotice() {
    var notice = node('div', 'atlas-notice'); notice.id = 'atlasNavigationNotice'; notice.hidden = true;
    var text = node('p'); text.id = 'atlasNavigationNoticeText';
    var dismiss = button('atlasNavigationNoticeDismiss', '×', function () { dismissNotice(); });
    dismiss.setAttribute('aria-label', 'Dismiss this notice'); dismiss.title = 'Dismiss';
    notice.append(text, dismiss);
    // Reading or reaching the notice pauses its timer; leaving it restarts the timer.
    notice.addEventListener('pointerenter', function () { clearTimeout(noticeTimer); });
    notice.addEventListener('focusin', function () { clearTimeout(noticeTimer); });
    notice.addEventListener('pointerleave', function () { if (!notice.hidden && !notice.contains(document.activeElement)) scheduleNoticeDismissal(); });
    notice.addEventListener('focusout', function (ev) { if (!notice.hidden && !notice.contains(ev.relatedTarget)) scheduleNoticeDismissal(); });
    notice.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); dismissNotice(); } });
    shield(notice);
    return notice;
  }
  function closeMissions(restoreFocus) {
    var drawer = $('atlasMissionBrowser');
    if (!drawer || drawer.hidden) return;
    missionScroll = $('atlasMissionList').scrollTop;
    sheetScroll = drawer.scrollTop;
    drawer.hidden = true;
    $('atlasMissionCreateHint').hidden = true;
    setMissionModal(false);
    $('atlasMissions').setAttribute('aria-expanded', 'false');
    if (restoreFocus) {
      var mobileEntry = $('atlasMobileMissions');
      (mobileEntry && mobileEntry.getClientRects().length ? mobileEntry : $('atlasMissions')).focus({ preventScroll: true });
    }
  }
  function setMissionModal(on) {
    if (!window.CovenMobileUI) return;
    if (on) window.CovenMobileUI.activate('atlasMissionBrowser'); else window.CovenMobileUI.sync();
  }
  function openMissions(restoreSelection, returnMission, filters) {
    if (filters) {
      missionQuery = filters.query; missionProject = filters.project; missionState = filters.state; missionScroll = filters.scroll; sheetScroll = filters.sheetScroll;
      $('atlasMissionSearch').value = missionQuery;
    }
    closeBrowse(false);
    var s = api.snapshot(true);
    if (!missionBrowserUsed) {
      missionProject = s.scope === 'coven' ? '' : s.active;
      missionBrowserUsed = true;
    }
    var drawer = $('atlasMissionBrowser');
    drawer.hidden = false;
    setMissionModal(window.matchMedia('(max-width: 1100px), (pointer: coarse)').matches);
    $('atlasMissions').setAttribute('aria-expanded', 'true');
    updateMissions(s);
    $('atlasMissionList').scrollTop = missionScroll;
    drawer.scrollTop = sheetScroll;
    var selected = restoreSelection && drawer.querySelector('.atlas-mission-row[aria-current="true"]:not([hidden])');
    var returnRow = returnMission && listedRow('atlasMissionList', '.atlas-mission-row', returnMission.project, returnMission.id);
    (returnRow && drawer.contains(returnRow) && !returnRow.hidden ? returnRow : selected || $('atlasMissionSearch')).focus({ preventScroll: true });
  }
  function currentFilters() {
    return {query: missionQuery, project: missionProject, state: missionState, scroll: missionScroll, sheetScroll: sheetScroll};
  }
  function missionMatcher(filters) {
    var words = filters.query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return function (m) {
      if (filters.project && filters.project !== m.project) return false;
      if (filters.state === 'requests' ? !m.needs : filters.state && filters.state !== m.state) return false;
      var searchable = [m.name, m.project, m.council, m.stateLabel, m.requestPreview].join(' ').toLocaleLowerCase();
      return words.every(function (word) { return searchable.includes(word); });
    };
  }
  function matchingMissions(items, filters) {
    return items.filter(missionMatcher(filters));
  }
  function updateMissions(s) {
    var filter = $('atlasMissionProject'), items = s.missionItems || [];
    if (!filter) return;
    if (missionProject && !s.projects.some(function (p) { return p.key === missionProject; })) missionProject = '';
    var matches = missionMatcher(currentFilters()), shown = 0, scoped = 0;
    var rows = items.map(function (m) {
      if (!missionProject || missionProject === m.project) scoped++;
      var match = matches(m); if (match) shown++;
      var requests = m.needs ? m.needs + (m.needs === 1 ? ' pending request' : ' pending requests') : '';
      var agentLabel = m.agents == null ? '' : m.agents + (m.agents === 1 ? ' agent' : ' agents');
      return {project: m.project, id: String(m.id), name: m.name, hidden: !match, state: m.state, stateLabel: m.stateLabel,
        stateHidden: m.state === 'needsYou' && m.needs > 0, current: s.active === m.project && s.missionId === m.id,
        label: m.name + ', ' + m.project + ', ' + m.stateLabel + (agentLabel ? ', ' + agentLabel : '') + (requests ? ', ' + requests : '') + (m.requestPreview ? '. ' + m.requestPreview : '') + '. Open mission details',
        projectHidden: !!missionProject, stats: [agentLabel, m.council].filter(Boolean).join(' · '), pending: requests, preview: m.requestPreview || '', seal: m.seal};
    });
    missionsDrawn = drawList(drawMissions, {missions: rows, projects: s.projects.map(function (p) { return p.key; })}, missionsDrawn,
      $('atlasMissionList'), $('atlasMissionSearch'), !$('atlasMissionBrowser').hidden);
    filter.value = missionProject;
    var add = $('atlasMissionCreate'), hint = $('atlasMissionCreateHint');
    var reason = missionProject && api.missionCreationHint(missionProject);
    add.disabled = !!reason;
    add.title = reason || (missionProject ? 'Create a mission in ' + missionProject : 'Choose a Project for the new mission');
    if (reason || missionProject) {
      hint.textContent = reason || '';
      hint.hidden = !reason;
    }
    $('atlasMissionState').value = missionState;
    var count = (missionQuery.trim() || missionState ? shown + ' of ' + scoped : scoped) + (scoped === 1 ? ' mission' : ' missions') + (missionProject ? ' in ' + missionProject : ' across all Projects');
    if ($('atlasMissionCount').textContent !== count) $('atlasMissionCount').textContent = count;
    var empty = $('atlasMissionEmpty');
    empty.hidden = shown > 0;
    if (!shown) {
      if (scoped) empty.textContent = 'No matching missions. Try another search or clear the filters.';
      else if (missionProject && !reason) empty.textContent = 'This Project has no missions yet. Choose New mission to start one.';
      else empty.textContent = 'No missions at this replay position. Choose a Project or move forward on the timeline.';
    }
    var defaultProject = s.scope === 'project' ? s.active : '';
    $('atlasMissionReset').hidden = !missionQuery && !missionState && (!missionProject || missionProject === defaultProject);
  }
  function openMissionsForProject(key) {
    missionProject = key; missionBrowserUsed = true; missionQuery = missionState = ''; missionScroll = sheetScroll = 0;
    $('atlasMissionSearch').value = '';
    openMissions(false);
  }
  function filterProjects() {
    var needle = projectQuery.trim().toLocaleLowerCase(), count = 0;
    var rows = projectRows.map(function (row) {
      var hidden = !row.key.toLocaleLowerCase().includes(needle);
      if (!hidden) count++;
      return Object.assign({}, row, {hidden: hidden});
    });
    var matches = needle && !$('atlasSidebar').hidden ? api.directoryMissions(projectQuery) : [];
    // Projects keep model order and matching missions follow them, however the query narrowed or broadened.
    projectsDrawn = drawList(drawProjects, {projects: rows, results: matches.map(function (mission) {
      return {project: mission.project, id: String(mission.id), name: mission.name};
    })}, projectsDrawn, $('atlasProjects'), $('atlasProjectSearch'), true);
    if ($('atlasLayoutPage').hidden) $('atlasProjectsTitle').textContent = needle ? 'Search results' : 'Projects';
    var total = count + matches.length;
    var result = needle ? count + (count === 1 ? ' Project' : ' Projects') + ' · ' + matches.length + (matches.length === 1 ? ' mission' : ' missions') : count + (count === 1 ? ' Project' : ' Projects');
    if ($('atlasProjectCount').textContent !== result) $('atlasProjectCount').textContent = result;
    $('atlasProjectBadge').textContent = String(total);
    $('atlasProjectClear').hidden = !projectQuery;
    $('atlasProjectEmpty').hidden = total > 0;
  }
  function directoryResults() { return $('atlasProjects').closest('.atlas-directory-results'); }
  function openDirectoryMission(row) {
    var origin = {query: projectQuery, project: row.dataset.project, id: row.dataset.mission,
      scroll: directoryResults().scrollTop, sheetScroll: $('atlasSidebar').scrollTop};
    closeBrowse(false);
    var order = api.directoryMissions(origin.query);
    if (!api.openMission(origin.project, origin.id, 'side', {directory: origin, order: order})) {
      restoreDirectory(origin);
      announce('That mission is no longer available. Choose another result.', {visible: true});
    }
  }
  function restoreDirectory(origin, mission) {
    projectQuery = origin.query; $('atlasProjectSearch').value = projectQuery;
    openBrowse();
    var target = mission || origin;
    var row = listedRow('atlasProjects', '.atlas-search-mission', target.project, target.id);
    (row || $('atlasProjectSearch')).focus({preventScroll: true});
    directoryResults().scrollTop = origin.scroll;
    $('atlasSidebar').scrollTop = origin.sheetScroll;
    return !!row;
  }
  function mount(client) {
    if (api) return;
    api = client;
    // The native picker owns the first Escape, including inside a mobile sheet.
    if (window.CSS && CSS.supports('selector(select:open)')) {
      window.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && event.target.closest?.('.compass-select:open, [data-slot="native-select"]:open')) event.stopPropagation();
      }, true);
    }
    document.body.classList.add('atlas-enhanced');
    document.body.dataset.atlasScope = 'coven';
    document.body.classList.remove('atlas-browse-open');
    var stage = $('stage');
    // The header's controls are drawn by the workspace header island (ui/src/islands/workspace-header.tsx,
    // mounted by workspace-header.js). This module keeps their events and state.
    var head = $('atlasHeader');
    $('atlasOverview').addEventListener('click', function () { closeBrowse(false); closeMissions(false); api.overview(); });
    $('atlasProject').addEventListener('click', function () { closeBrowse(false); closeMissions(false); api.openProject(api.snapshot().active); });
    var browse = $('atlasBrowse');
    browse.addEventListener('click', function (event) {
      if ($('atlasSidebar').hidden) openBrowse(event.detail === 0); else closeBrowse(false);
    });
    browse.addEventListener('pointerdown', function () { browseOrigin = document.activeElement; });
    browse.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') browseOrigin = browse;
    });
    var missions = $('atlasMissions');
    missions.addEventListener('click', function () {
      if ($('atlasMissionBrowser').hidden) openMissions(false); else closeMissions(false);
    });
    var lab = $('atlasLab');
    lab.addEventListener('click', function () {
      closeBrowse(false); closeMissions(false);
      if (window.CovenSealLab) window.CovenSealLab.open(lab);
    });
    // Place and view controls keep their presses and keys from the page, as before. Inbox, Stop and Tools
    // do not: the page closes their panels on an outside press.
    shieldWithin(head, [browse, $('atlasOverview'), $('atlasProject'), $('atlasViewSlot'), missions, lab]);

    // The left rail's two panels. The hosts, their place, focus, keys and events stay here; the left rail
    // islands (ui/src/islands/left-rail.tsx) draw what is inside them.
    var aside = node('aside', 'atlas-sidebar'); aside.id = 'atlasSidebar'; aside.hidden = true;
    // WebKit can focus a button’s ancestor on mouse-down. Keep that focus inside the open drawer.
    aside.tabIndex = -1;
    aside.setAttribute('aria-labelledby', 'atlasProjectsTitle');
    var missionBrowser = node('aside', 'atlas-mission-browser'); missionBrowser.id = 'atlasMissionBrowser'; missionBrowser.hidden = true;
    missionBrowser.tabIndex = -1;
    missionBrowser.setAttribute('aria-labelledby', 'atlasMissionsTitle');
    stage.append(aside, missionBrowser);
    drawProjects = window.CompassUI.projectsRail(aside);
    drawMissions = window.CompassUI.missionsRail(missionBrowser);

    $('atlasProjectCount').className = 'sr-only';
    $('atlasBrowseClose').addEventListener('click', function () { closeBrowse(true); });
    var projectSearch = $('atlasProjectSearch');
    projectSearch.addEventListener('input', function () { projectQuery = projectSearch.value; filterProjects(); });
    $('atlasProjectClear').addEventListener('click', function () {
      projectSearch.value = projectQuery = ''; filterProjects(); projectSearch.focus();
    });
    $('atlasNewProject').addEventListener('click', function () { closeBrowse(false); api.newProject(); });
    $('atlasProjects').addEventListener('click', function (ev) {
      var row = ev.target.closest('.atlas-project');
      if (!row) return;
      if (row.dataset.mission) { openDirectoryMission(row); return; }
      closeBrowse(false); api.openProject(row.dataset.project);
      $('atlasProject').focus({ preventScroll: true });
    });
    var simulation = $('atlasLayoutPage'), total = $('atlasCustomCount'), reset = $('atlasResetLayout'), progress = $('atlasLayoutStatus');
    $('atlasLayoutBack').addEventListener('click', function () { setProjectPage(false, true); });
    total.addEventListener('input', function () { total.setCustomValidity(''); });
    var layoutRequest = 0;
    async function populate(count) {
      var request = ++layoutRequest;
      simulation.setAttribute('aria-busy', 'true');
      reset.hidden = false;
      progress.textContent = count ? 'Preparing a Coven with ' + count + ' Projects…' : 'Removing extra samples…';
      try {
        if (await api.setProjectCount(count) && request === layoutRequest) { progress.textContent = ''; closeBrowse(true); }
      } catch (error) {
        if (request === layoutRequest) progress.textContent = 'Could not prepare the sample projects. ' + error.message;
      } finally {
        if (request === layoutRequest) {
          simulation.removeAttribute('aria-busy');
          reset.hidden = !Number(simulation.dataset.samples);
        }
      }
    }
    $('atlasLayoutCustom').addEventListener('submit', function (event) {
      event.preventDefault();
      var count = total.valueAsNumber;
      if (!Number.isSafeInteger(count) || count < 1) { total.setCustomValidity('Enter a positive whole number within the safe integer range.'); total.reportValidity(); return; }
      populate(count);
    });
    $('atlasLayoutPresets').addEventListener('click', function (ev) {
      var preset = ev.target.closest('button[data-total]');
      if (preset) populate(Number(preset.dataset.total));
    });
    reset.addEventListener('click', function () { populate(0); });
    $('atlasOpenLayout').addEventListener('click', function () { setProjectPage(true, true); });
    $('atlasLegend').addEventListener('click', function () { closeBrowse(true); api.legend(); });
    bindProjectCapture();
    bindResultKeys(aside, projectSearch, $('atlasProjects'), dismissBrowse);
    shield(aside);
    // ⌘B (Ctrl+B off Apple platforms) opens and closes the Project rail, as in the kit. It listens in the
    // capture phase because the rail keeps its own keys from the page.
    var apple = /Mac|iPhone|iPad/.test(navigator.platform);
    window.addEventListener('keydown', function (ev) {
      if (ev.key !== 'b' || ev.altKey || ev.shiftKey || ev.repeat || (apple ? !ev.metaKey || ev.ctrlKey : !ev.ctrlKey || ev.metaKey)) return;
      if (aside.hidden && (document.querySelector('dialog[open], .modal:not([hidden]), #compassPortals [role="dialog"]') || browse.closest('[inert]') || !browse.getClientRects().length)) return;
      ev.preventDefault();
      if (aside.hidden) { browseOrigin = document.activeElement; openBrowse(true); } else closeBrowse(true);
    }, true);

    $('atlasMissionClose').addEventListener('click', function () { closeMissions(true); });
    var createHint = $('atlasMissionCreateHint'), createMission = $('atlasMissionCreate');
    var search = $('atlasMissionSearch'), projectSelect = $('atlasMissionProject'), stateSelect = $('atlasMissionState');
    createMission.addEventListener('click', function () {
      if (!missionProject) {
        createHint.textContent = 'Choose a Project, then select New mission.';
        createHint.hidden = false;
        projectSelect.focus();
        return;
      }
      if (api.missionCreationHint(missionProject)) return;
      closeMissions(false);
      api.newMission(missionProject, function () {
        openMissions(false);
        createMission.focus({preventScroll: true});
      });
    });
    search.addEventListener('input', function () { missionQuery = search.value; missionScroll = sheetScroll = 0; updateMissions(api.snapshot()); $('atlasMissionList').scrollTop = 0; });
    projectSelect.addEventListener('change', function () { createHint.hidden = true; createHint.textContent = ''; missionProject = projectSelect.value; missionScroll = sheetScroll = 0; updateMissions(api.snapshot()); $('atlasMissionList').scrollTop = 0; });
    stateSelect.addEventListener('change', function () { missionState = stateSelect.value; missionScroll = sheetScroll = 0; updateMissions(api.snapshot()); $('atlasMissionList').scrollTop = 0; });
    $('atlasMissionReset').addEventListener('click', function () {
      missionQuery = missionProject = missionState = ''; search.value = ''; missionScroll = sheetScroll = 0;
      createHint.hidden = true; createHint.textContent = '';
      updateMissions(api.snapshot()); $('atlasMissionList').scrollTop = 0; search.focus({ preventScroll: true });
    });
    $('atlasMissionList').addEventListener('click', function (ev) {
      var row = ev.target.closest('.atlas-mission-row');
      if (!row) return;
      closeMissions(false);
      var filters = currentFilters();
      var order = matchingMissions(api.snapshot('review').missionItems, filters);
      if (!api.openMission(row.dataset.project, row.dataset.mission, 'side', {filters: filters, order: order})) {
        announce('That mission is no longer available. Choose another mission.');
        openMissions(false);
      }
    });
    bindResultKeys(missionBrowser, search, $('atlasMissionList'), closeMissions);
    shield(missionBrowser);
    var navigationStatus = node('span', 'sr-only'); navigationStatus.id = 'atlasNavigationStatus';
    navigationStatus.setAttribute('role', 'status'); navigationStatus.setAttribute('aria-live', 'polite');

    var familiars = node('div', 'atlas-familiar-chips'); familiars.id = 'atlasFamiliars';
    familiars.setAttribute('role', 'group'); familiars.setAttribute('aria-label', 'Filter by familiar');
    familiars.addEventListener('keydown', function (ev) {
      var buttons = Array.from(familiars.querySelectorAll('button'));
      var at = buttons.indexOf(document.activeElement), next;
      if (at < 0 || !buttons.length) return;
      if (ev.key === 'ArrowRight') next = (at + 1) % buttons.length;
      else if (ev.key === 'ArrowLeft') next = (at + buttons.length - 1) % buttons.length;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = buttons.length - 1;
      if (next != null) { ev.preventDefault(); buttons[next].focus({ preventScroll: true }); }
    });
    shield(familiars);
    var cameraDock = node('div', 'atlas-camera-dock'); cameraDock.id = 'atlasCameraDock';
    cameraDock.setAttribute('role', 'toolbar'); cameraDock.setAttribute('aria-label', 'Map controls');
    [
      ['atlasZoomOut', 'out', 'Zoom out', '<path d="M3 8h10"/>'],
      ['atlasZoomIn', 'in', 'Zoom in', '<path d="M3 8h10M8 3v10"/>'],
      ['atlasFit', 'fit', 'Fit view', '<path d="M2 6V2h4m4 0h4v4m0 4v4h-4m-4 0H2v-4"/><circle cx="8" cy="8" r="1.5"/>'],
      ['atlasFormation', 'formation', 'Mission grid', '<rect x="2" y="2" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="2" width="4.5" height="4.5" rx="1"/><rect x="2" y="9.5" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1"/>'],
      ['atlasLock', 'lock', 'Lock the map', '<rect x="3" y="7" width="10" height="7" rx="1.5"/><path class="lock-closed" d="M5 7V5a3 3 0 0 1 6 0v2"/><path class="lock-open" d="M5 7V5a3 3 0 0 1 5.7-1.3"/>']
    ].forEach(function (item) {
      var control = button(item[0], '', function () { api.camera(item[1]); });
      control.innerHTML = '<svg aria-hidden="true" viewBox="0 0 16 16">' + item[3] + '</svg>';
      control.setAttribute('aria-label', item[2]); control.title = item[2]; cameraDock.append(control);
    });
    shield(cameraDock);
    var tools = $('workspaceTools'), toolsButton = tools.firstElementChild;
    tools.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape' || !tools.open) return;
      var pill = tools.querySelector('.pill[open]');
      if (pill) { pill.open = false; pill.querySelector('summary').focus(); }
      else { tools.open = false; toolsButton.focus(); }
      ev.stopPropagation(); ev.preventDefault();
    });
    tools.addEventListener('toggle', function () {
      if (!tools.open) tools.querySelectorAll('.pill[open]').forEach(function (pill) { pill.open = false; });
    });
    var traceTouch = false;
    document.addEventListener('pointerdown', function (ev) {
      traceTouch = ev.pointerType === 'touch' && $('traceBody').contains(ev.target);
      if (tools.open && !tools.contains(ev.target)) tools.open = false;
    }, true);
    document.addEventListener('keydown', function () { traceTouch = false; }, true);
    document.addEventListener('focusin', function (ev) {
      // WebKit can focus the map between an inside Trace tap and its click.
      if (tools.open && !traceTouch && !tools.contains(ev.target)) tools.open = false;
    });
    var footer = node('div', 'atlas-map-footer');
    footer.append(familiars, cameraDock);
    stage.append(buildNotice(), aside, missionBrowser, footer, navigationStatus);
    document.addEventListener('pointerdown', function (ev) {
      if (!aside.hidden && !aside.contains(ev.target) && !browse.contains(ev.target)) closeBrowse(false);
      if (!missionBrowser.hidden && !missionBrowser.contains(ev.target) && !missions.contains(ev.target)) closeMissions(false);
    });
    document.addEventListener('focusin', function (ev) {
      // Mobile focus belongs to the shared sheet manager. Reparenting a sheet
      // during a display change must not be interpreted as dismissing it.
      if (window.matchMedia('(max-width: 1100px), (pointer: coarse)').matches) return;
      if (!aside.hidden && !aside.contains(ev.target) && ev.target !== browse) closeBrowse(false);
      if (!missionBrowser.hidden && !missionBrowser.contains(ev.target) && ev.target !== missions) closeMissions(false);
    });
    update(true);
  }
  function update(force) {
    if (!api) return;
    var s = api.snapshot();
    if (!s) return;
    document.body.dataset.atlasScope = s.scope;
    $('atlasOverview').setAttribute('aria-pressed', String(s.scope === 'coven'));
    $('atlasProject').setAttribute('aria-pressed', String(s.scope !== 'coven'));
    $('atlasProject').title = 'Project view · ' + s.active;
    $('atlasProject').setAttribute('aria-label', 'Open current project, ' + s.active);
    $('atlasMissions').setAttribute('aria-label', 'Browse ' + s.missions + (s.missions === 1 ? ' mission' : ' missions'));
    api.syncReviewEntry(s.scope === 'coven', s.scope === 'coven' ? s.needs : s.projects.find(p => p.key === s.active)?.needs || 0);
    if (s.scope === 'coven') $('workspaceTools').open = false;
    if (s.camera) {
      ['atlasZoomOut', 'atlasZoomIn', 'atlasFit', 'atlasFormation'].forEach(function (id) { $(id).disabled = s.camera.locked; });
      var formation = $('atlasFormation'), grid = s.camera.formation === 'grid';
      formation.setAttribute('aria-pressed', String(grid));
      formation.title = grid ? 'Switch to ring formation' : 'Switch to grid formation';
      var dock = $('atlasCameraDock'), lock = $('atlasLock');
      if (dock.dataset.locked !== String(s.camera.locked)) {
        dock.dataset.locked = String(s.camera.locked);
        lock.setAttribute('aria-pressed', String(s.camera.locked));
        lock.title = s.camera.locked ? 'Unlock the map' : 'Lock the map';
        lock.setAttribute('aria-label', lock.title);
      }
      $('atlasCameraDock').setAttribute('aria-label', s.camera.locked ? 'Map controls. Map locked.' : 'Map controls. Drag to pan. Pinch with two fingers to zoom.');
    }
    if (!$('atlasMissionBrowser').hidden) updateMissions(s);
    var signature = JSON.stringify([s.projects, s.familiars, s.highlight, s.active]);
    if (force || signature !== lastSignature) {
      lastSignature = signature;
      projectRows = s.projects.map(function (p) {
        var missionLabel = p.missions + (p.missions === 1 ? ' mission' : ' missions');
        var agentLabel = p.agents == null ? '' : p.agents + (p.agents === 1 ? ' agent' : ' agents');
        var projectLabel = [p.key, missionLabel, agentLabel].filter(Boolean).join(', ') + (p.needs ? ', ' + p.needs + (p.needs === 1 ? ' request needs you' : ' requests need you') : '');
        var names = p.previewNames || [], remaining = p.missions - names.length;
        if (names.length) projectLabel += '. Missions: ' + names.join(', ') + (remaining ? ', and ' + remaining + ' more' : '');
        return {key: p.key, hidden: false, active: p.key === s.active,
          meta: p.missions || p.agents ? [missionLabel, agentLabel].filter(Boolean).join(' · ') : 'No missions yet',
          state: p.needs ? p.needs + (p.needs === 1 ? ' request' : ' requests') : p.agents || p.missions ? '' : 'Dormant',
          stateKind: p.needs ? 'attention' : p.agents || p.missions ? 'active' : 'dormant',
          summary: names.join(' · ') + (names.length && remaining > 0 ? ' · +' + remaining : ''), label: projectLabel};
      });
      var extra = s.projects.filter(function (p) { return p.layoutDemo; }).length;
      var fixed = s.projects.length - extra, layout = $('atlasLayoutPage');
      layout.dataset.samples = String(extra);
      $('atlasLayoutSize').textContent = s.projects.length + (s.projects.length === 1 ? ' project on the map' : ' projects on the map');
      $('atlasSampleCount').textContent = extra ? extra + ' temporary' : '';
      $('atlasSampleCount').hidden = !extra;
      $('atlasCountMinimum').textContent = 'Minimum ' + Math.max(1, fixed) + ' to keep your existing projects.';
      $('atlasCustomCount').min = String(Math.max(1, fixed));
      $('atlasCustomCount').placeholder = String(s.projects.length);
      $('atlasResetLayout').hidden = !extra && !layout.hasAttribute('aria-busy');
      Array.from($('atlasLayoutPresets').children).forEach(function (preset) {
        preset.disabled = Number(preset.dataset.total) < fixed;
        preset.setAttribute('aria-pressed', String(Number(preset.dataset.total) === s.projects.length));
      });
      filterProjects();
      s.familiars.forEach(function (f) {
        var b = familiarNodes.get(f.key);
        if (!b) {
          b = button('', '', function () { api.highlight(api.snapshot().highlight === f.key ? null : f.key); }, 'atlas-familiar');
          b.dataset.familiar = f.key;
          var mark = node('span', 'atlas-familiar-mark'); mark.setAttribute('aria-hidden', 'true');
          b.append(mark, node('span', 'atlas-familiar-name'));
          $('atlasFamiliars').append(b); familiarNodes.set(f.key, b);
        }
        b.style.setProperty('--hue', f.color);
        b.querySelector('.atlas-familiar-mark').innerHTML = f.avatar;
        b.querySelector('.atlas-familiar-name').textContent = f.name;
        b.setAttribute('aria-pressed', String(s.highlight === f.key));
        var description = f.name + ', ' + f.agents + (f.agents === 1 ? ' delegated agent across ' : ' delegated agents across ') + f.projects + (f.projects === 1 ? ' Project' : ' Projects');
        b.title = description + (s.highlight === f.key ? '. Select again to show all familiars.' : '. Follow this familiar.');
        b.setAttribute('aria-label', description + (s.highlight === f.key ? '. Clear familiar filter' : '. Highlight assignments'));
      });
      familiarNodes.forEach(function (b, k) { if (!s.familiars.some(function (f) { return f.key === k; })) { b.remove(); familiarNodes.delete(k); } });
    } else if (projectQuery && !$('atlasSidebar').hidden) filterProjects();
  }
  window.CovenAtlas = { mount: mount, update: update, restoreDirectory: restoreDirectory, matchingMissions: matchingMissions, openMissions: openMissions, openMissionsForProject: openMissionsForProject, closeMissions: closeMissions, closeBrowse: closeBrowse, dismissBrowse: dismissBrowse, announce: announce, dismissNotice: dismissNotice };
}());
