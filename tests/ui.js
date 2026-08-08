/* Browser tests: drives the real UI with real DOM events in headless Chrome.
     node tests/ui.js            run every suite
     node tests/ui.js --keep     leave the generated pages in tests/.tmp
   Needs a Chrome/Chromium binary; set CHROME to point at one. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const TMP = path.join(__dirname, '.tmp');
const KEEP = process.argv.indexOf('--keep') !== -1;

const CHROME = process.env.CHROME || ['google-chrome', 'chromium', 'chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(bin => {
  try { execFileSync('which', [bin], { stdio: 'ignore' }); return true; }
  catch (e) { return fs.existsSync(bin); }
});
if (!CHROME) {
  console.error('No Chrome found. Set CHROME=/path/to/chrome and retry.');
  process.exit(2);
}

/* the page under test, with file:// paths so it runs without a server */
let SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace('href="css/main.css"', 'href="file://' + path.join(ROOT, 'css/main.css') + '"')
  .replace(/src="js\//g, 'src="file://' + path.join(ROOT, 'js') + '/');

const HELPERS = `
  function el(s){ return document.querySelector(s); }
  function all(s){ return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function gone(s){ var n = el(s); return !n || getComputedStyle(n).display === 'none'; }
  function hit(h){ var n = document.querySelector('[data-hole="'+h+'"]');
    if(!n) throw new Error('no hole '+h); return n; }
  function click(n){ if(!n) throw new Error('missing node');
    n.dispatchEvent(new MouseEvent('click',{bubbles:true})); }
  function tool(t){ if(el('#tool-'+t).getAttribute('aria-pressed')!=='true') click(el('#tool-'+t)); }
  function place(t,a,b){ tool(t); click(hit(a)); click(hit(b)); }
  function nCmp(){ return el('#layer-components').children.length; }
  function ohms(v){ click(document.querySelector('.rval[data-ohms="'+v+'"]')); }
  function power(){ click(el('#btn-power')); }
  function hold(){ click(el('#btn-hold')); }
  function tier(i){ click(document.querySelector('[data-tier="'+i+'"]')); }
  function variant(i){ click(document.querySelector('[data-variant="'+i+'"]')); }
  function key(k, o){ document.dispatchEvent(new KeyboardEvent('keydown',
    Object.assign({key:k, bubbles:true, cancelable:true}, o||{}))); }
  function lit(){ return !!el('.cmp.led.lit'); }
  function tick(ms){ return new Promise(function(r){ setTimeout(r, ms || 0); }); }
`;

function write(name, body, preamble) {
  const head = `<script>${preamble || 'window.CC_TUTOR_BASE = null;'}</script>`;
  const script = `
<script>
var R = [];
function ok(n, cond, extra){ R.push((cond?'PASS ':'FAIL ')+n+(extra?' :: '+extra:'')); }
${HELPERS}
window.addEventListener('load', function(){ setTimeout(async function(){
  try { ${body} } catch (e) { R.push('FAIL threw :: ' + e.message); }
  document.body.setAttribute('data-test', R.join(' | '));
}, 400); });
</script>`;
  const file = path.join(TMP, name);
  fs.writeFileSync(file, SRC.replace('<script src=', head + '<script src=')
    .replace('</body>', script + '</body>'));
  return file;
}

function run(label, body, preamble) {
  const file = write(label.replace(/\W+/g, '_') + '.html', body, preamble);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-'));
  let dom = '';
  try {
    dom = execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox',
      '--user-data-dir=' + profile, '--virtual-time-budget=8000',
      /* a real viewport, so layout assertions mean something */
      '--window-size=1440,820', '--hide-scrollbars',
      '--dump-dom', 'file://' + file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) { dom = (e.stdout || '').toString(); }
  fs.rmSync(profile, { recursive: true, force: true });

  const m = /<body[^>]*data-test="([^"]*)"/s.exec(dom);
  console.log('\n== ' + label + ' ' + '='.repeat(Math.max(0, 60 - label.length)));
  if (!m) { console.log('  FAIL — page never reported (boot threw?)'); return [0, 1]; }
  const results = m[1].split('|').map(s => s.trim()
    .replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
  const bad = results.filter(r => !r.startsWith('PASS'));
  console.log('  ' + (results.length - bad.length) + '/' + results.length + ' passed');
  bad.forEach(b => console.log('   ' + b));
  return [results.length - bad.length, bad.length];
}

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });

const suites = [];

suites.push(['tier 1 — build, edit, power', `
  place('wire','SRC+','TP1');
  var before = nCmp();
  tool('remove'); click(hit('TP1'));
  ok('remove via hole', nCmp() === before - 1, before+'->'+nCmp());
  click(el('#btn-undo'));
  ok('undo restores', nCmp() === before);
  click(el('#btn-clear'));
  ok('clear empties board', nCmp() === 0);

  tool('wire');
  hit('A1').focus();
  key('ArrowRight'); key('ArrowRight'); key('Enter');
  key('ArrowDown'); key('ArrowDown'); key('Enter');
  ok('keyboard places a wire', nCmp() === 1, ''+nCmp());

  click(el('#btn-clear'));
  document.activeElement.blur();
  key(' ');
  ok('space energises', el('#btn-power').classList.contains('on'));
  ok('attempt counted', el('#tr-attempts').textContent === '01', el('#tr-attempts').textContent);
  ok('fault logged', el('#tr-last').textContent === 'no_led', el('#tr-last').textContent);
  ok('trace tier is 1', CC.session.trace().tier === 1);

  key(' ');
  place('wire','SRC+','TP1'); click(hit('SRC-')); click(hit('TN1'));
  click(hit('TP7')); click(hit('E7'));
  place('led','A7','A11'); place('wire','E11','TN11');
  power();
  ok('overcurrent detected', el('#tr-last').textContent === 'no_current_limit',
     el('#tr-last').textContent);
  ok('LED shown damaged', !!el('.cmp.damaged'));
  place('resistor','A11','A15');
  ok('edit de-energises', !el('#btn-power').classList.contains('on'));
  ok('damage cleared on edit', !el('.cmp.damaged'));

  click(el('#btn-clear'));
  place('wire','SRC+','TP1'); click(hit('SRC-')); click(hit('TN1'));
  click(hit('TP7')); click(hit('E7'));
  place('resistor','A7','A11'); place('led','A15','A11'); place('wire','E15','TN15');
  power();
  ok('reads as reversed', el('#tr-last').textContent === 'reversed_polarity',
     el('#tr-last').textContent);
  key('Escape');
  click(el('.cmp.led .led-dome'));
  power();
  ok('flip fixes it', el('#verdict').classList.contains('good'), el('#verdict').textContent);

  click(el('#btn-next'));
  ok('advanced to T1-B', el('#ch-id').textContent === 'T1-B', el('#ch-id').textContent);
  ok('T1-B ships prewired', nCmp() === 6, ''+nCmp());
  ok('trace reset', el('#tr-attempts').textContent === '00');
  ok('tier 1 hides drive band', gone('#sp-band-row'));
  ok('tier 1 hides condition', gone('#sp-cond-row'));
  ok('tier 1 hides stock strip', gone('#stock-block'));
  ok('tier 1 hides logic block', gone('#logic-block'));
  ok('tier 1 hides logic module', gone('#mcu-module'));
  ok('tier 1 hides button part', gone('#tool-button'));
`]);

suites.push(['tier 2 — resistor sizing', `
  tier(1);
  ok('loaded T2-A', el('#ch-id').textContent === 'T2-A', el('#ch-id').textContent);
  ok('spec shows Vf 1.80', el('#sp-vf').textContent === '1.80 V', el('#sp-vf').textContent);
  ok('spec shows band', !gone('#sp-band-row') && /65/.test(el('#sp-band').textContent));
  ok('stock strip has 5 values', all('.rval').length === 5);
  ok('nothing preselected', !el('.rval.on'));
  tool('resistor');
  ok('cannot arm without a value', el('#tool-resistor').getAttribute('aria-pressed') !== 'true');

  ohms(100);
  ok('picking a value arms the tool', el('#tool-resistor').getAttribute('aria-pressed') === 'true');
  click(hit('A7')); click(hit('A11'));
  place('led','A11','A15'); place('wire','E15','TN15');
  power();
  ok('100 Ω overcurrent', el('#tr-last').textContent === 'no_current_limit',
     el('#tr-last').textContent);
  ok('over-driven LED still emits', lit());
  ok('over-driven LED not destroyed', !el('.cmp.damaged'));
  ok('over-driven LED reads hot', !!el('.cmp.led.hot'));
  ok('trace tier is 2', CC.session.trace().tier === 2);
  ok('trace shape holds', (function(){ var f = CC.session.trace().faults[0];
    return f && f.code && f.tier === 2 && f.challenge === 'T2-A' && typeof f.t === 'number'; })());

  ohms(470);
  ok('swap de-energises', !el('#btn-power').classList.contains('on'));
  ok('still one resistor', all('.cmp.resistor').length === 1);
  power();
  ok('470 Ω under-driven', el('#tr-last').textContent === 'under_driven', el('#tr-last').textContent);
  ok('under-driven LED emits dim', !!el('.cmp.led.lit.dim'));
  ok('readout shows 470', el('#ro-r').textContent === '470 Ω', el('#ro-r').textContent);

  ohms(220); power();
  ok('220 Ω passes', el('#verdict').classList.contains('good'), el('#verdict').textContent);
  ok('lit and not dim', lit() && !el('.cmp.led.dim'));
  ok('success reports drive %', /% of rated drive/.test(el('#log').textContent));

  click(el('#btn-next'));
  ok('advanced to T2-B', el('#ch-id').textContent === 'T2-B', el('#ch-id').textContent);
  ok('strip preselects fitted 220', el('.rval.on').textContent === '220');
  ok('9 V on the supply', el('#sp-vcc').textContent === '9.00 V', el('#sp-vcc').textContent);
  power();
  ok('ships overcurrent', el('#tr-last').textContent === 'no_current_limit');
  ohms(470); power();
  ok('470 Ω fixes the 9 V rail', el('#verdict').classList.contains('good'));

  click(el('#btn-next'));
  ok('advanced to T2-C', el('#ch-id').textContent === 'T2-C', el('#ch-id').textContent);
  ok('spec shows Vf 3.40', el('#sp-vf').textContent === '3.40 V', el('#sp-vf').textContent);
  power();
  ok('220 Ω now under-drives', el('#tr-last').textContent === 'under_driven');
  ok('white LED renders cool', !!el('.cmp.led.cool'));
  ohms(100); power();
  ok('100 Ω passes T2-C', el('#verdict').classList.contains('good'));
`]);

suites.push(['tier 3 — digital input', `
  tier(2);
  ok('loaded T3-A', el('#ch-id').textContent === 'T3-A', el('#ch-id').textContent);
  ok('logic module visible', !gone('#mcu-module'));
  ok('hold control visible', !gone('#logic-block'));
  ok('hold control is in the sticky footer',
     !!el('#btn-hold').closest('.block-power'));
  ok('hold stays on screen when the panel scrolls',
     el('#btn-hold').getBoundingClientRect().bottom <= window.innerHeight,
     Math.round(el('#btn-hold').getBoundingClientRect().bottom) + ' / ' + window.innerHeight);
  ok('power stays on screen when the panel scrolls',
     el('#btn-power').getBoundingClientRect().bottom <= window.innerHeight,
     Math.round(el('#btn-power').getBoundingClientRect().bottom) + ' / ' + window.innerHeight);
  ok('logic readout visible', !gone('#logic-row'));
  ok('button part stocked', !gone('#tool-button'));
  ok('stock strip hidden', gone('#stock-block'));
  ok('condition shown', /HELD/.test(el('#sp-cond').textContent), el('#sp-cond').textContent);
  ok('output side prewired', nCmp() === 6, ''+nCmp());

  ok('IN takes jumpers only', (function(){
    tool('button'); click(hit('IN'));
    var blocked = el('#probe-status').classList.contains('bad');
    key('Escape'); return blocked; })());

  place('wire','IN','A5');
  place('button','A5','TP5');
  power();
  ok('no pull resistor floats', el('#tr-last').textContent === 'input_floating',
     el('#tr-last').textContent);
  ok('IN reads FLOAT', el('#ro-in').textContent === 'FLOAT', el('#ro-in').textContent);
  ok('LED dark while floating', !lit());
  ok('trace tier is 3', CC.session.trace().tier === 3);
  ok('trace shape holds', (function(){ var f = CC.session.trace().faults[0];
    return f && f.code === 'input_floating' && f.tier === 3 &&
           f.challenge === 'T3-A' && typeof f.t === 'number'; })());

  place('resistor','B5','TN5');
  ok('pull is 10 kΩ not the limiter', /10 k/.test(el('#part-res-sub').textContent),
     el('#part-res-sub').textContent);
  ok('pull objective ticks', all('.objectives li.done').length === 3,
     all('.objectives li.done').length + '/3');
  power();
  ok('pull-down completes it', el('#verdict').classList.contains('good'), el('#verdict').textContent);
  ok('released reads LOW', el('#ro-in').textContent === 'LOW', el('#ro-in').textContent);
  ok('released leaves LED dark', !lit());
  ok('OUT low when IN low', el('#ro-out').textContent === 'LOW');

  var attempts = el('#tr-attempts').textContent;
  hold();
  ok('held reads HIGH', el('#ro-in').textContent === 'HIGH', el('#ro-in').textContent);
  ok('held lights the LED', lit());
  ok('OUT high when IN high', el('#ro-out').textContent === 'HIGH');
  ok('button cap shows pressed', !!el('.cmp.button.pressed'));
  ok('probing does not count an attempt', el('#tr-attempts').textContent === attempts,
     attempts + '->' + el('#tr-attempts').textContent);
  ok('still solved while held', el('#verdict').classList.contains('good'));
  hold();
  ok('release restores', el('#ro-in').textContent === 'LOW' && !lit());

  // inverted condition on the same board
  click(el('#btn-next'));
  click(el('#btn-next'));
  ok('advanced to T3-C', el('#ch-id').textContent === 'T3-C', el('#ch-id').textContent);
  ok('condition inverted', /RELEASED/.test(el('#sp-cond').textContent), el('#sp-cond').textContent);
  power();
  ok('T3-A wiring is inverted here', el('#tr-last').textContent === 'logic_inverted',
     el('#tr-last').textContent);

  tool('remove'); click(hit('TP5')); click(hit('TN5'));
  key('Escape');
  place('button','A5','TN5');
  place('resistor','B5','TP5');
  power();
  ok('pull-up satisfies it', el('#verdict').classList.contains('good'), el('#verdict').textContent);
  ok('released lights the LED', lit());
  hold();
  ok('held goes dark', !lit());
`]);

suites.push(['tier 1 — adaptive tutor escalation', `
  function logText(){ return el('#log').textContent; }
  function hints(){ return all('.log-line.hint'); }
  function buildReversed(){
    click(el('#btn-clear'));
    place('wire','SRC+','TP1'); click(hit('SRC-')); click(hit('TN1'));
    click(hit('TP7')); click(hit('E7'));
    place('resistor','A7','A11'); place('led','A15','A11'); place('wire','E15','TN15');
  }

  ok('tutor came up online', /ONLINE/.test(el('#term-state-text').textContent),
     el('#term-state-text').textContent);

  buildReversed();
  power();
  ok('attempt 1 reversed', el('#tr-last').textContent === 'reversed_polarity',
     el('#tr-last').textContent);
  ok('attempt 1 asks for no hint', window.__calls.length === 0, ''+window.__calls.length);
  ok('attempt 1 renders no hint line', hints().length === 0);

  power(); power();
  ok('attempt 2 counted', el('#tr-attempts').textContent === '02', el('#tr-attempts').textContent);
  ok('attempt 2 requests a hint', window.__calls.length === 1, ''+window.__calls.length);
  ok('escalates to level 2', window.__calls[0].level === 2, JSON.stringify(window.__calls[0].level));
  ok('sends the fault code', window.__calls[0].code === 'reversed_polarity');
  ok('sends tier and challenge',
     window.__calls[0].tier === 1 && window.__calls[0].challenge === 'T1-A');
  ok('sends the instrument readings', (window.__calls[0].readings || []).length > 0);
  ok('hints counter moved', el('#tr-hints').textContent === '01', el('#tr-hints').textContent);
  await tick(30);
  ok('hint rendered in the log', /STUB HINT 2/.test(logText()), logText().slice(-90));
  ok('hint line stops showing as pending', !el('.log-line.hint.pending'));
  ok('trace exposes the hint text', CC.session.trace().hints.length === 1);

  power(); power(); await tick(30);
  ok('escalates to level 3', window.__calls[1].level === 3, JSON.stringify(window.__calls[1].level));
  ok('passes prior hints for de-duplication',
     (window.__calls[1].previousHints || []).length === 1);

  power(); power(); await tick(30);
  ok('escalates to level 4', window.__calls[2].level === 4);
  power(); power(); await tick(30);
  ok('level 4 is the ceiling', window.__calls[3].level === 4);

  ok('four hints logged', hints().length === 4, ''+hints().length);

  // a different fault type on its first appearance stays silent
  click(el('#btn-next'));
  var n = window.__calls.length;
  click(el('#btn-clear'));
  power(); await tick(30);
  ok('new challenge resets to silent', window.__calls.length === n, ''+(window.__calls.length-n));
  ok('hint history cleared', CC.session.trace().hints.length === 0);
`, `
  window.__calls = [];
  window.CC_TUTOR_BASE = '/stub';
  var realFetch = window.fetch;
  window.fetch = function (url, opts) {
    if (String(url).indexOf('/stub/health') === 0) {
      return Promise.resolve(new Response(
        JSON.stringify({ ok: true, model: 'stub-model', keyLoaded: true }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    if (String(url).indexOf('/stub/hint') === 0) {
      var body = JSON.parse(opts.body);
      window.__calls.push(body);
      return Promise.resolve(new Response(
        JSON.stringify({ hint: 'STUB HINT ' + body.level, model: 'stub-model' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    return realFetch.apply(window, arguments);
  };
`]);


let ok = 0, bad = 0;
suites.forEach(([label, body, pre]) => { const [p, f] = run(label, body, pre); ok += p; bad += f; });
if (!KEEP) fs.rmSync(TMP, { recursive: true, force: true });
console.log('\n' + ok + ' passed, ' + bad + ' failed\n');
process.exit(bad ? 1 : 0);
