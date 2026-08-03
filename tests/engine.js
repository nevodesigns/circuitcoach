/* Engine tests for all three tiers. No dependencies, no build:
     node tests/engine.js
   Loads the browser modules into a bare context and exercises the solver
   directly, so every verdict the tutor will read is pinned here. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'js');
const sandbox = { window: {}, console };
sandbox.global = sandbox;
vm.createContext(sandbox);
['board.js', 'circuit.js', 'challenges.js'].forEach(f => {
  vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), sandbox, { filename: f });
});
const CC = sandbox.window.CC;
const { analyze, inputLevel, fmtOhms } = CC.circuit;
const { TIER1, TIER2, TIER3, E12 } = CC.challenges;

let id = 0;
const w = (a, b) => ({ id: 'c' + ++id, type: 'wire', a, b });
const r = (a, b, ohms) => ({ id: 'c' + ++id, type: 'resistor', a, b, ohms: ohms || 220 });
const d = (a, b) => ({ id: 'c' + ++id, type: 'led', a, b });
const btn = (a, b) => ({ id: 'c' + ++id, type: 'button', a, b });
const ship = ch => { id = 0; return ch.preplaced.map(p => Object.assign({ id: 's' + ++id }, p)); };

let pass = 0, fail = 0;
function head(t) { console.log('\n== ' + t + ' ' + '='.repeat(Math.max(0, 70 - t.length))); }
function check(name, comps, ch, expect, extra) {
  const res = analyze(comps, ch, { pressed: false });
  const got = res.ok ? 'ok' : res.code;
  let good = got === expect;
  if (good && extra) good = extra(res, comps, ch);
  good ? pass++ : fail++;
  console.log((good ? '  ok  ' : ' FAIL ') + name.padEnd(34) + got +
    (good ? '' : '   << expected ' + expect));
  if (!good) (res.lines || []).forEach(l => console.log('        | ' + l));
  return res;
}
function is(name, cond, detail) {
  cond ? pass++ : fail++;
  console.log((cond ? '  ok  ' : ' FAIL ') + name.padEnd(34) + (detail || ''));
}

/* ------------------------------------------------------------------ tier 1 */

function loop(ohms) {
  id = 0;
  return [w('SRC+', 'TP2'), w('SRC-', 'TN2'), w('TP7', 'E7'),
    r('A7', 'A11', ohms), d('A11', 'A15'), w('E15', 'TN15')];
}
const [T1A, T1B, T1C] = TIER1;

head('T1-A  polarity and completeness');
check('empty board', [], T1A, 'no_led');
check('led only, nothing tied', (id = 0, [d('A5', 'A9')]), T1A, 'supply_open');
check('loop open, no resistor', (id = 0, [
  w('SRC+', 'TP2'), w('SRC-', 'TN2'), w('TP7', 'E7'), d('A7', 'A11')]), T1A, 'no_resistor');
check('loop closed, no resistor', (id = 0, [
  w('SRC+', 'TP2'), w('SRC-', 'TN2'), w('TP7', 'E7'),
  d('A7', 'A11'), w('E11', 'TN11')]), T1A, 'no_current_limit');
check('led + resistor, no supply', (id = 0, [
  r('A7', 'A11'), d('A11', 'A15')]), T1A, 'supply_open');
check('supply half tied', (id = 0, [
  w('SRC+', 'TP2'), w('TP7', 'E7'), r('A7', 'A11'), d('A11', 'A15')]), T1A, 'supply_open');
check('correct build', loop(220), T1A, 'ok');
check('led reversed', loop(220).map(c => c.type === 'led' ? { ...c, a: c.b, b: c.a } : c),
  T1A, 'reversed_polarity');
check('return leg missing', loop(220).filter(c => c.b !== 'TN15'), T1A, 'open_circuit');
check('hard short', (id = 0, [
  w('SRC+', 'TP2'), w('SRC-', 'TN2'), w('TP7', 'TN7'),
  r('A7', 'A11'), d('A11', 'A15')]), T1A, 'short_circuit');
check('led legs same column', (id = 0, [
  w('SRC+', 'TP2'), w('SRC-', 'TN2'), w('TP7', 'E7'),
  r('A7', 'A11'), d('A11', 'B11'), w('E11', 'TN11')]), T1A, 'led_shorted');
check('jumper across the led', loop(220).concat([w('A11', 'A15')]), T1A, 'led_shorted');
/* a bare jumper here would short the LED outright; a second element leaves
   its legs on different nodes and makes a genuine parallel path */
check('parallel path around led', loop(220).concat([r('B11', 'TN13', 470)]), T1A, 'led_bypassed');

head('T1-B / T1-C  preplaced boards');
check('T1-B ships reversed', ship(T1B), T1B, 'reversed_polarity');
check('T1-B after flip', ship(T1B).map(c => c.type === 'led' ? { ...c, a: c.b, b: c.a } : c),
  T1B, 'ok');
check('T1-C ships unbuilt', ship(T1C), T1C, 'no_led');
check('T1-C one half only', ship(T1C).concat((id = 100, [
  r('A8', 'A12'), d('A12', 'A16'), w('E16', 'TN16')])), T1C, 'led_not_straddling');
check('T1-C straddling', ship(T1C).concat((id = 200, [
  r('A8', 'A12'), d('A12', 'F12'), w('J12', 'TN16')])), T1C, 'ok');
check('rails independent top/bottom', (id = 0, [
  w('SRC+', 'TP2'), w('SRC-', 'BN2'), w('TP7', 'E7'),
  r('A7', 'A11'), d('A11', 'A15'), w('E15', 'TN15')]), T1A, 'open_circuit');

head('T1  metrics');
{
  const m = analyze(loop(220), T1A).metrics;
  is('I = 13.64 mA', Math.abs(m.current - 0.013636) < 1e-5, (m.current * 1000).toFixed(2) + ' mA');
  is('V_R = 3.00 V', Math.abs(m.vres - 3) < 1e-6, m.vres.toFixed(2) + ' V');
  is('P = 27.3 mW', Math.abs(m.power - 0.027272) < 1e-5, (m.power * 1000).toFixed(1) + ' mW');
}

head('board integrity');
{
  const H = CC.board.HOLES;
  const rails = Object.keys(H).filter(k => H[k].row === 'TP').length;
  is('A1 and J18 exist', !!H.A1 && !!H.J18);
  is('rails skip every 6th column', rails === 15, rails + ' holes per rail');
  is('TP6 does not exist', !H.TP6);
  is('IN and OUT exist', !!H.IN && !!H.OUT);
  const bad = [];
  [TIER1, TIER2, TIER3].forEach(t => t.forEach(ch => ch.preplaced.forEach(p => {
    [p.a, p.b].forEach(h => { if (!H[h]) bad.push(ch.id + ':' + h); });
  })));
  is('every preplaced hole is real', bad.length === 0, bad.join(', '));
}

/* ------------------------------------------------------------------ tier 2 */

const [T2A, T2B, T2C] = TIER2;

head('T2  resistor sizing against the drive band');
[[T2A, '5 V / Vf 1.80', ['no_current_limit', 'no_current_limit', 'ok', 'under_driven', 'under_driven']],
 [T2B, '9 V / Vf 2.00', ['no_current_limit', 'no_current_limit', 'no_current_limit', 'no_current_limit', 'ok']],
 [T2C, '5 V / Vf 3.40', ['ok', 'under_driven', 'under_driven', 'under_driven', 'under_driven']]
].forEach(([ch, label, want]) => {
  E12.forEach((v, i) => {
    const res = analyze(loop(v), ch);
    const got = res.ok ? 'ok' : res.code;
    const good = got === want[i];
    good ? pass++ : fail++;
    console.log((good ? '  ok  ' : ' FAIL ') + (ch.id + ' ' + v + ' Ω').padEnd(34) +
      got.padEnd(18) + (res.metrics.drive * 100).toFixed(0) + '% of rated' +
      (good ? '' : '   << expected ' + want[i]));
  });
});

head('T2  exactly one stock value passes each variant');
[[T2A, 220], [T2B, 470], [T2C, 100]].forEach(([ch, want]) => {
  const winners = E12.filter(v => analyze(loop(v), ch).ok);
  is(ch.id + ' answer is ' + want + ' Ω', winners.length === 1 && winners[0] === want,
    'passing: [' + winners.join(', ') + ']');
});

head('T2  as-shipped boards and severity split');
check('T2-A ships unbuilt', ship(T2A), T2A, 'no_led');
check('T2-B ships overcurrent', ship(T2B), T2B, 'no_current_limit',
  res => (res.damaged || []).length === 0 && !!res.litLed);
check('T2-C ships under-driven', ship(T2C), T2C, 'under_driven', res => !!res.litLed);
check('past 2x rating destroys', loop(100), T2B, 'no_current_limit',
  res => (res.damaged || []).length === 1 && !res.litLed);
check('tier 1 has no drive band', loop(470), T1A, 'ok',
  res => res.lines.every(l => l.indexOf('rated drive') === -1));

/* ------------------------------------------------------------------ tier 3 */

const [T3A, T3B, T3C] = TIER3;
function out3() {
  id = 0;
  return [w('SRC+', 'TP2'), w('SRC-', 'TN2'),
    w('OUT', 'F4'), r('F4', 'F8', 220), d('F8', 'F12'), w('J12', 'TN14')];
}
const pullDown = () => [w('IN', 'A5'), btn('A5', 'TP5'), r('B5', 'TN5', 10000)];
const pullUp = () => [w('IN', 'A5'), btn('A5', 'TN5'), r('B5', 'TP5', 10000)];

/* the condition is about both button states, so assert the pair */
function behaves(want) {
  return (res, comps, ch) =>
    !!analyze(comps, ch, { pressed: true }).litLed === want.held &&
    !!analyze(comps, ch, { pressed: false }).litLed === want.released;
}

head('T3-A  "LED on while held"');
check('pull-down + button to +', out3().concat(pullDown()), T3A, 'ok',
  behaves({ held: true, released: false }));
check('no pull resistor', out3().concat([w('IN', 'A5'), btn('A5', 'TP5')]), T3A, 'input_floating');
check('no button', out3().concat([w('IN', 'A5'), r('B5', 'TN5', 10000)]), T3A, 'no_button');
check('IN never tied to the board', out3().concat([btn('A5', 'TP5'), r('B5', 'TN5', 10000)]),
  T3A, 'input_floating');
check('pull-up + button to −', out3().concat(pullUp()), T3A, 'logic_inverted');
check('button off to one side', out3().concat(
  [w('IN', 'A5'), r('B5', 'TN5', 10000), btn('A9', 'TP9')]), T3A, 'input_stuck');
check('IN jumpered hard to +', out3().concat(
  [w('IN', 'A5'), w('B5', 'TP5'), r('C5', 'TN5', 10000), btn('D5', 'TP7')]), T3A, 'input_stuck');
check('button shorts the rails', out3().concat(
  [w('IN', 'A5'), r('B5', 'TN5', 10000), btn('TP9', 'TN9')]), T3A, 'short_circuit');

head('T3  output-branch faults still surface');
check('LED pulled out', out3().filter(c => c.type !== 'led').concat(pullDown()), T3A, 'no_led');
check('LED reversed', out3().map(c => c.type === 'led' ? { ...c, a: c.b, b: c.a } : c)
  .concat(pullDown()), T3A, 'reversed_polarity');
check('OUT never wired', out3().filter(c => c.a !== 'OUT').concat(pullDown()), T3A, 'supply_open');
check('limiter removed', out3().filter(c => c.ohms !== 220)
  .concat([w('F4', 'F8')]).concat(pullDown()), T3A, 'no_current_limit');

head('T3-B  ships with nothing holding the pin');
check('as shipped', ship(T3B), T3B, 'input_floating',
  res => /button released, IN reaches neither rail/.test(res.lines[0]) &&
    /R to SRC\+ = open · R to SRC− = open/.test(res.lines[1]) &&
    /only while held/.test(res.lines[2]));
check('pull-down added', ship(T3B).concat([r('B5', 'TN5', 10000)]), T3B, 'ok',
  behaves({ held: true, released: false }));
check('pull-up added instead', ship(T3B).concat([r('B5', 'TP5', 10000)]), T3B, 'input_stuck');

head('T3-C  "LED on while released"');
check('as shipped (T3-A network)', ship(T3C), T3C, 'logic_inverted',
  res => /lights while held/.test(res.lines[1]) && /on while released/.test(res.lines[2]));
check('pull-up + button to −', out3().concat(pullUp()), T3C, 'ok',
  behaves({ held: false, released: true }));

head('T3  the answer inverts between A and C');
[['pull-down network', pullDown, 'ok', 'logic_inverted'],
 ['pull-up network', pullUp, 'logic_inverted', 'ok']].forEach(([name, net, eA, eC]) => {
  const a = analyze(out3().concat(net()), T3A), c = analyze(out3().concat(net()), T3C);
  is(name, (a.ok ? 'ok' : a.code) === eA && (c.ok ? 'ok' : c.code) === eC,
    'T3-A ' + (a.ok ? 'ok' : a.code) + ' · T3-C ' + (c.ok ? 'ok' : c.code));
});

head('T3  input level readings');
[['pull-down, released', pullDown(), false, 'LOW'],
 ['pull-down, held', pullDown(), true, 'HIGH'],
 ['pull-up, released', pullUp(), false, 'HIGH'],
 ['pull-up, held', pullUp(), true, 'LOW'],
 ['no pull, released', [w('IN', 'A5'), btn('A5', 'TP5')], false, 'FLOAT']
].forEach(([name, net, pressed, want]) => {
  const got = inputLevel(out3().concat(net), pressed);
  is(name, got.level === want,
    got.level.padEnd(7) + 'R+ ' + fmtOhms(got.rHigh).padEnd(9) + 'R− ' + fmtOhms(got.rLow));
});

head('trace contract  {code, tier, challenge, t}');
{
  const seen = {};
  [[TIER1, 1], [TIER2, 2], [TIER3, 3]].forEach(([tiers, n]) =>
    tiers.forEach(ch => { seen[ch.tier] = true; is(ch.id + ' declares tier ' + n, ch.tier === n); }));
  const codes = Object.keys(CC.circuit.ERR).map(k => CC.circuit.ERR[k]);
  is('fault codes are unique', new Set(codes).size === codes.length, codes.length + ' codes');
  is('tier 3 codes present',
    ['no_button', 'input_floating', 'input_stuck', 'logic_inverted']
      .every(c => codes.indexOf(c) !== -1));
  is('tier 1/2 codes kept', ['no_led', 'reversed_polarity', 'no_current_limit', 'under_driven']
    .every(c => codes.indexOf(c) !== -1));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
