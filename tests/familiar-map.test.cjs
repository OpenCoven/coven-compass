const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../dist/index.html'), 'utf8');
const fragment = (a, b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
const deps = fragment('const NS =', 'const $ =');
const layout = vm.runInNewContext(deps + '\n' + fragment('const pol =','const unit =') + '\n' +
  'const seatId = (m,k) => m + ":" + k;\n' + fragment('function layoutOf(', 'function makeProject(') + '\nlayoutOf');

test('each council badge sits between its mission and its own agent cluster', () => {
  const trace = [{type: 'mission.opened', mission: 'm'}];
  for (const familiar of ['astra','cody','echo','charm']) trace.push({type: 'council.seated', mission: 'm', familiar});
  const world = layout(trace);
  const angle = world.ang.get('m') * Math.PI / 180;
  const mission = [world.lead * Math.cos(angle), world.lead * Math.sin(angle)];
  const positions = [...world.seat.values()];
  for (const seat of positions) {
    const dx = seat.bx - mission[0], dy = seat.by - mission[1];
    assert.ok(Math.hypot(dx, dy) > 65, 'badge clears the mission ring');
    assert.ok(dx * (seat.x - seat.bx) + dy * (seat.y - seat.by) > 0, 'agents sit outward');
    for (const other of positions) if (seat !== other) assert.ok(Math.hypot(seat.bx - other.bx, seat.by - other.by) > 32);
  }
});

test('a legacy saved familiar keeps its valid symbol, color and roles', () => {
  const FAM = Object.fromEntries(['astra','cody','echo','charm'].map(k => [k, {}]));
  const context = {FAM, ROLES: {Researcher: 1, Hacker: 1, Correspondent: 1, Reviewer: 1, Recorder: 1},
    document: {documentElement: {style: {setProperty() {}}}}};
  vm.runInNewContext(fragment('const SYMS =','applyFams(store.get') + '\napplyFams({cody:{solid:"Cube",sym:"hex",roles:["Reviewer"],color:"#6FCFB8"}});', context);
  assert.equal(FAM.cody.sym, 'hex');
  assert.equal(FAM.cody.color, '#6FCFB8');
  assert.equal(FAM.cody.role, 'Reviewer');
  assert.equal(FAM.cody.solid, undefined);
});

test('task planes reserve their staffed footprint and clear the largest familiar disc', () => {
  const trace = [{type: 'mission.opened', mission: 'm'}];
  const counts = [1, 4, 16, 64, 9, 2, 1, 3];
  counts.forEach((count, i) => {
    trace.push({type: 'council.seated', mission: 'm', familiar: String(i)});
    for (let j = 0; j < count; j++) trace.push({type: 'agent.spawned', mission: 'm', familiar: String(i), agent: i + '/' + j});
  });
  const seats = [...layout(trace).seat.values()];
  const reach = seat => Math.hypot(seat.x - seat.bx, seat.y - seat.by);
  assert.ok(reach(seats[0]) < reach(seats[3]), 'a single agent takes less branch space than a large task group');
  seats.forEach((seat, i) => {
    const halfWidth = Math.min(36, Math.max(9, 8 * Math.sqrt(counts[i])));
    for (const other of seats) {
      const dx = Math.max(0, Math.abs(other.bx - seat.x) - halfWidth);
      const dy = Math.max(0, Math.abs(other.by - seat.y) - .82 * halfWidth);
      assert.ok(Math.hypot(dx, dy) >= 25 + 7.9, 'both council rows stay clear of the task surfaces');
    }
  });
});

test('faded familiar marks keep 3:1 on the graphite map for every default color', () => {
  const vars = {}, FAM = Object.fromEntries(['astra','cody','echo','charm'].map(k => [k, {}]));
  const context = {FAM, ROLES: {Researcher: 1, Hacker: 1, Correspondent: 1, Reviewer: 1, Recorder: 1},
    document: {documentElement: {style: {setProperty(k, v) { vars[k] = v; }}}}};
  vm.runInNewContext(fragment('const SYMS =','applyFams(store.get') + '\napplyFams(null); this.fadeFloor = fadeFloor; this.parseColor = parseColor;', context);
  const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
  const lum = q => .2126 * lin(q[0]) + .7152 * lin(q[1]) + .0722 * lin(q[2]);
  const ratio = (x, y) => { const p = lum(x), q = lum(y); return (Math.max(p, q) + .05) / (Math.min(p, q) + .05); };
  const surfaces = [[7, 7, 8], [16, 16, 17], [18, 18, 19], [22, 22, 23]];
  for (const k of ['astra','cody','echo','charm']) {
    const c = context.parseColor(FAM[k].color), floor = Number(vars[`--fam-${k}-fade`]);
    assert.equal(floor, context.fadeFloor(c));
    for (const base of [.45, .5, .55, .6]) {
      const a = Math.max(base, floor);
      for (const b of surfaces) assert.ok(ratio([c.r, c.g, c.b].map((v, i) => v * a + b[i] * (1 - a)), b) >= 3, `${k} at ${base} on ${b}`);
    }
  }
  assert.ok(Number(vars['--fam-echo-fade']) > .6, 'Echo deep rises above the shared fade');
  for (const k of ['astra','cody','charm']) assert.ok(Number(vars[`--fam-${k}-fade`]) <= .5, `${k} keeps its base fade`);
});

test('every faded familiar mark takes the 3:1 floor', () => {
  const css = source + fs.readFileSync(path.join(__dirname, '../dist/semantic-map.css'), 'utf8');
  for (const rule of ['.agent.idle .o{', '.dot.idle i{', '.leaders line{', '.lane{', '.squad-plane .task-region line {', '.squad-plane line {']) {
    const body = css.slice(css.indexOf(rule), css.indexOf('}', css.indexOf(rule)));
    assert.match(body, /opacity:\s*max\(\.\d+,\s*var\(--hue-fade, ?0\)\)/, rule);
  }
});

test('colors retired from the swatch list keep their names', () => {
  const retired = vm.runInNewContext(fragment('const HUES_RETIRED =', 'const FAM_DEF =') + '\nHUES_RETIRED');
  const hues = vm.runInNewContext(fragment('const HUES =', '};') + '}; HUES');
  for (const hex of ['#E8C99A', '#EBAACB', '#A3DCC3', '#B4BCC9']) { assert.ok(retired[hex]); assert.equal(hues[hex], undefined); }
});
