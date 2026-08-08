/* Live end-to-end check: drives the real page against a running Flask proxy
   and a real Gemini call. Spends API quota, so it is deliberately separate
   from `node tests/ui.js`.

     python server/app.py &
     node tests/live-hint.js

   Reports the exact hint text returned, or the exact error if the call fails. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { execFileSync } = require('child_process');

const BASE = process.env.CC_BASE || 'http://127.0.0.1:5000';
const TMP = path.join(__dirname, '.tmp-live');

const CHROME = process.env.CHROME || ['google-chrome', 'chromium', 'chromium-browser']
  .find(bin => { try { execFileSync('which', [bin], { stdio: 'ignore' }); return true; }
    catch (e) { return false; } });
if (!CHROME) { console.error('No Chrome found.'); process.exit(2); }

function get(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let b = ''; res.on('data', d => { b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    }).on('error', reject);
  });
}

/* Build T1-A with the LED reversed, power on twice, then wait for the tutor.
   Attempt 1 must stay silent; attempt 2 of the same fault must produce a hint. */
const BODY = `
  function el(s){ return document.querySelector(s); }
  function hit(h){ return document.querySelector('[data-hole="'+h+'"]'); }
  function click(n){ n.dispatchEvent(new MouseEvent('click',{bubbles:true})); }
  function tool(t){ if(el('#tool-'+t).getAttribute('aria-pressed')!=='true') click(el('#tool-'+t)); }
  function place(t,a,b){ tool(t); click(hit(a)); click(hit(b)); }
  function power(){ click(el('#btn-power')); }
  function tick(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }

  var out = { steps: [] };
  function note(k, v){ out.steps.push(k + '=' + v); }

  window.addEventListener('load', function(){ setTimeout(async function(){
    try {
      note('tutorState', el('#term-state-text').textContent);

      place('wire','SRC+','TP1'); click(hit('SRC-')); click(hit('TN1'));
      click(hit('TP7')); click(hit('E7'));
      place('resistor','A7','A11');
      place('led','A15','A11');          // cathode toward the resistor: reversed
      place('wire','E15','TN15');

      power();
      await tick(200);
      out.attempt1Fault = el('#tr-last').textContent;
      out.attempt1Hints = el('#tr-hints').textContent;
      out.attempt1HintLines = document.querySelectorAll('.log-line.hint').length;

      power(); power();                   // off, then on again: attempt 2
      out.attempt2Attempts = el('#tr-attempts').textContent;

      // real network call, so poll rather than assume a duration
      var waited = 0;
      while (waited < 40000) {
        var line = document.querySelector('.log-line.hint');
        if (line && !line.classList.contains('pending')) break;
        await tick(250); waited += 250;
      }
      out.waitedMs = waited;

      var hintLine = document.querySelector('.log-line.hint');
      out.hintText = hintLine ? hintLine.querySelector('.log-msg').textContent : null;
      out.stillPending = hintLine ? hintLine.classList.contains('pending') : null;
      out.hintsCounter = el('#tr-hints').textContent;
      out.trace = CC.session.trace();
    } catch (e) {
      out.threw = e.message;
    }
    document.title = 'DONE';
    document.body.setAttribute('data-live', JSON.stringify(out));
  }, 500); });
`;

(async () => {
  process.stdout.write('checking ' + BASE + '/api/health ... ');
  let health;
  try { health = await get(BASE + '/api/health'); }
  catch (e) {
    console.log('FAILED\n  ' + e.message + '\n  Start it with: python server/app.py');
    process.exit(1);
  }
  console.log('HTTP ' + health.status + '  ' + health.body.trim());
  if (health.status !== 200) process.exit(1);

  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });

  /* served from the Flask origin, so /api is same-origin and the page is
     exactly what a learner would load */
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
    /* the probe page is served from a subdirectory, so relative js/ and css/
       paths need to resolve from the server root, not from beside it */
    .replace('<head>', '<head>\n<base href="/">')
    .replace('</body>', '<script>' + BODY + '</script></body>');
  fs.writeFileSync(path.join(TMP, 'live.html'), page);

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-live-'));
  let dom = '';
  try {
    dom = execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--no-sandbox',
      '--user-data-dir=' + profile, '--window-size=1440,900', '--hide-scrollbars',
      '--virtual-time-budget=60000',
      '--dump-dom', BASE + '/tests/.tmp-live/live.html'],
      { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) { dom = (e.stdout || '').toString(); }
  fs.rmSync(profile, { recursive: true, force: true });

  const m = /<body[^>]*data-live="([^"]*)"/s.exec(dom);
  if (!m) {
    console.log('\nPage never reported. First 400 chars of DOM:\n' + dom.slice(0, 400));
    process.exit(1);
  }
  const decode = s => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'");
  const r = JSON.parse(decode(m[1]));

  console.log('\n--- attempt 1 (should be silent) ---');
  console.log('  tutor panel      : ' + (r.steps || []).join(', '));
  console.log('  fault classified : ' + r.attempt1Fault);
  console.log('  hints requested  : ' + r.attempt1Hints);
  console.log('  hint lines in log: ' + r.attempt1HintLines);

  console.log('\n--- attempt 2 (should produce a real hint) ---');
  console.log('  attempts counter : ' + r.attempt2Attempts);
  console.log('  waited for reply : ' + r.waitedMs + ' ms');
  console.log('  hints requested  : ' + r.hintsCounter);
  console.log('  still pending    : ' + r.stillPending);
  console.log('  hint text        : ' + JSON.stringify(r.hintText));
  if (r.threw) console.log('  PAGE THREW       : ' + r.threw);
  if (r.trace) {
    console.log('\n--- session trace the tutor reads ---');
    console.log('  ' + JSON.stringify(r.trace));
  }

  const failed = !r.hintText || r.stillPending || /unavailable/i.test(r.hintText || '');
  console.log('\n' + (failed ? 'RESULT: no usable hint' : 'RESULT: real hint returned') + '\n');
  process.exit(failed ? 1 : 0);
})();
