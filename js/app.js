/* app.js — Tier 1 shell: parts bin, placement, power cycle, serial log.
   Session state (attempts, fault history, time on task) is tracked here
   already so the adaptive tutor can read it without a rewrite later. */
(function (global) {
  'use strict';
  var CC = global.CC;
  var board = CC.board;
  var circuit = CC.circuit;

  var WIRE_COLOURS = ['#C08552', '#E8A33D', '#7C8983', '#3E6F5E', '#EDEAE2'];
  var TOOL_HINT = {
    led: ['pick the ANODE hole (long leg, current in)', 'pick the CATHODE hole (flat side)'],
    resistor: ['pick the first hole', 'pick the second hole'],
    wire: ['pick the first hole', 'pick the second hole']
  };

  var state = {
    variantIndex: 0,
    challenge: null,
    components: [],
    seq: 0,
    tool: null,
    pending: null,
    wireColour: 0,
    energised: false,
    solved: false,
    result: null,
    damaged: {},
    /* session trace — the tutor's input surface */
    attempts: 0,
    hintsRequested: 0,
    faults: [],
    startedAt: Date.now(),
    focusHole: 'A1',
    undo: []
  };

  var el = {};
  var layers = null;

  /* ---- helpers -------------------------------------------------------- */

  function $(id) { return document.getElementById(id); }
  function n2(v) { return (v < 10 ? '0' : '') + v; }
  function clock() {
    var s = Math.floor((Date.now() - state.startedAt) / 1000);
    return n2(Math.floor(s / 60)) + ':' + n2(s % 60);
  }
  function attach(hole) {
    return state.components.filter(function (c) { return c.a === hole || c.b === hole; });
  }
  function counts() {
    var out = { led: 0, resistor: 0, wire: 0 };
    state.components.forEach(function (c) { out[c.type]++; });
    return out;
  }
  function snapshot() {
    state.undo.push(state.components.map(function (c) {
      return { id: c.id, type: c.type, a: c.a, b: c.b, ohms: c.ohms, colour: c.colour };
    }));
    if (state.undo.length > 40) state.undo.shift();
  }

  /* ---- component geometry -------------------------------------------- */

  function wirePath(p1, p2) {
    var dx = p2.x - p1.x, dy = p2.y - p1.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var bow = Math.min(26, d * 0.16);
    var mx = (p1.x + p2.x) / 2 + (-dy / d) * bow;
    var my = (p1.y + p2.y) / 2 + (dx / d) * bow;
    return 'M' + p1.x + ',' + p1.y + ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) +
      ' ' + p2.x + ',' + p2.y;
  }

  function midAngle(p1, p2) {
    return {
      x: (p1.x + p2.x) / 2,
      y: (p1.y + p2.y) / 2,
      deg: Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI,
      d: Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2))
    };
  }

  var BANDS_220 = ['#B8493F', '#B8493F', '#5C4033', '#C08552'];

  function renderResistor(c, cls) {
    var p1 = board.pos(c.a), p2 = board.pos(c.b);
    var m = midAngle(p1, p2);
    var len = Math.max(20, Math.min(46, m.d * 0.6));
    var out = '<g class="cmp resistor ' + cls + '" data-cmp="' + c.id + '">';
    out += '<line class="leg" x1="' + p1.x + '" y1="' + p1.y + '" x2="' + p2.x + '" y2="' + p2.y + '"/>';
    out += '<g transform="translate(' + m.x.toFixed(1) + ',' + m.y.toFixed(1) +
      ') rotate(' + m.deg.toFixed(1) + ')">';
    out += '<rect class="res-body" x="' + (-len / 2) + '" y="-7.5" width="' + len +
      '" height="15" rx="6"/>';
    BANDS_220.forEach(function (col, i) {
      var x = -len / 2 + 6 + i * ((len - 14) / 3.6);
      out += '<rect class="res-band" x="' + x.toFixed(1) + '" y="-7.5" width="3" height="15" fill="' + col + '"/>';
    });
    out += '</g></g>';
    return out;
  }

  function renderLed(c, cls, lit, brightness) {
    var pa = board.pos(c.a), pk = board.pos(c.b);
    /* body sits off-centre toward the cathode, so the anode leg reads as the
       long leg — the same cue a learner uses on a real LED */
    var bx = pa.x + (pk.x - pa.x) * 0.62;
    var by = pa.y + (pk.y - pa.y) * 0.62;
    var deg = Math.atan2(pa.y - pk.y, pa.x - pk.x) * 180 / Math.PI;

    var out = '<g class="cmp led ' + cls + (lit ? ' lit' : '') + '" data-cmp="' + c.id + '">';
    out += '<line class="leg leg-cathode" x1="' + pk.x + '" y1="' + pk.y + '" x2="' + bx.toFixed(1) +
      '" y2="' + by.toFixed(1) + '"/>';
    out += '<line class="leg leg-anode" x1="' + pa.x + '" y1="' + pa.y + '" x2="' + bx.toFixed(1) +
      '" y2="' + by.toFixed(1) + '"/>';

    /* silkscreen + tick beside the anode leg */
    var lx = bx - pa.x, ly = by - pa.y;
    var ll = Math.sqrt(lx * lx + ly * ly) || 1;
    out += '<text class="led-plus" x="' + (pa.x + lx * 0.34 - ly / ll * 9).toFixed(1) +
      '" y="' + (pa.y + ly * 0.34 + lx / ll * 9).toFixed(1) +
      '" text-anchor="middle" dominant-baseline="central">+</text>';

    out += '<g transform="translate(' + bx.toFixed(1) + ',' + by.toFixed(1) +
      ') rotate(' + deg.toFixed(1) + ')">';
    if (lit) {
      out += '<circle class="led-glow" r="30" opacity="' + (0.12 + 0.26 * brightness).toFixed(2) + '"/>';
    }
    out += '<path class="led-dome" d="M -6,-10.39 A 12,12 0 1 1 -6,10.39 Z"/>';
    out += '<line class="led-bar" x1="-14" y1="-8" x2="-14" y2="8"/>';
    if (lit) out += '<circle class="led-core" r="5.2"/>';
    if (state.damaged[c.id]) {
      out += '<line class="led-crack" x1="-5.5" y1="-5.5" x2="5.5" y2="5.5"/>';
      out += '<line class="led-crack" x1="5.5" y1="-5.5" x2="-5.5" y2="5.5"/>';
    }
    out += '</g></g>';
    return out;
  }

  function renderWire(c, cls) {
    var p1 = board.pos(c.a), p2 = board.pos(c.b);
    var colour = WIRE_COLOURS[c.colour % WIRE_COLOURS.length];
    var out = '<g class="cmp wire ' + cls + '" data-cmp="' + c.id + '">';
    out += '<path class="wire-jacket" d="' + wirePath(p1, p2) + '" stroke="' + colour + '"/>';
    out += '<circle class="wire-boot" cx="' + p1.x + '" cy="' + p1.y + '" r="3.6" fill="' + colour + '"/>';
    out += '<circle class="wire-boot" cx="' + p2.x + '" cy="' + p2.y + '" r="3.6" fill="' + colour + '"/>';
    out += '</g>';
    return out;
  }

  function renderComponents() {
    var res = state.result;
    var faulted = {};
    if (state.energised && res && res.focus) res.focus.forEach(function (id) { faulted[id] = true; });
    var litId = state.energised && res && res.ok ? res.litLed : null;
    var brightness = res && res.metrics ? (res.metrics.brightness || 0) : 0;

    var order = { wire: 0, resistor: 1, led: 2 };
    var sorted = state.components.slice().sort(function (a, b) {
      return order[a.type] - order[b.type];
    });

    layers.components.innerHTML = sorted.map(function (c) {
      var cls = faulted[c.id] ? 'fault' : '';
      if (state.damaged[c.id]) cls += ' damaged';
      if (c.type === 'wire') return renderWire(c, cls);
      if (c.type === 'resistor') return renderResistor(c, cls);
      return renderLed(c, cls, c.id === litId, brightness);
    }).join('');
  }

  /* ---- ghost preview -------------------------------------------------- */

  function renderGhost(cursor) {
    if (!state.pending) { layers.ghost.innerHTML = ''; return; }
    var p1 = board.pos(state.pending.hole);
    /* the anchor shows the moment a first leg is picked, before any mouse move */
    var out = '<circle class="ghost-anchor" cx="' + p1.x + '" cy="' + p1.y + '" r="7"/>';
    if (cursor) {
      out = '<line class="ghost-line" x1="' + p1.x + '" y1="' + p1.y +
        '" x2="' + cursor.x.toFixed(1) + '" y2="' + cursor.y.toFixed(1) + '"/>' + out;
    }
    layers.ghost.innerHTML = out;
  }

  function svgPoint(evt) {
    var svg = el.svg;
    var rect = svg.getBoundingClientRect();
    var vb = board.GEOM;
    var scale = Math.min(rect.width / vb.W, rect.height / vb.H);
    var ox = (rect.width - vb.W * scale) / 2;
    var oy = (rect.height - vb.H * scale) / 2;
    return {
      x: (evt.clientX - rect.left - ox) / scale,
      y: (evt.clientY - rect.top - oy) / scale
    };
  }

  /* ---- log ------------------------------------------------------------ */

  function log(tag, text, cls) {
    var line = document.createElement('div');
    line.className = 'log-line' + (cls ? ' ' + cls : '');
    line.innerHTML =
      '<span class="log-t">[t+' + clock() + ']</span>' +
      '<span class="log-tag">' + (tag || '').padEnd(4, ' ').replace(/ /g, '&nbsp;') + '</span>' +
      '<span class="log-msg"></span>';
    line.querySelector('.log-msg').textContent = text;
    el.log.appendChild(line);
    el.log.scrollTop = el.log.scrollHeight;
  }

  function logRule() {
    var d = document.createElement('div');
    d.className = 'log-rule';
    el.log.appendChild(d);
  }

  /* ---- readout / trace ------------------------------------------------ */

  function setReadout(m, live) {
    var vals = {
      'ro-vrail': (live ? m.vcc.toFixed(2) : '0.00') + ' V',
      'ro-i': live ? circuit.fmtA(m.current) : '0.00 mA',
      'ro-vled': live ? (m.vled < 0 ? '−' + Math.abs(m.vled).toFixed(2) : m.vled.toFixed(2)) + ' V' : '0.00 V',
      'ro-vr': live ? m.vres.toFixed(2) + ' V' : '0.00 V',
      'ro-r': (m.ohms ? m.ohms : 0) + ' Ω',
      'ro-p': live ? circuit.fmtW(m.power) : '0.0 mW'
    };
    Object.keys(vals).forEach(function (k) { $(k).textContent = vals[k]; });
  }

  function setTrace() {
    $('tr-attempts').textContent = n2(state.attempts);
    $('tr-faults').textContent = n2(state.faults.length);
    var last = state.faults[state.faults.length - 1];
    $('tr-last').textContent = last ? last.code : '—';
    $('tr-hints').textContent = n2(state.hintsRequested);
  }

  function tickClock() { $('tr-time').textContent = clock(); }

  /* ---- objectives ----------------------------------------------------- */

  function objectiveState() {
    var c = counts();
    var ch = state.challenge;
    var leds = state.components.filter(function (x) { return x.type === 'led'; });
    var straddles = leds.some(function (l) {
      var ha = board.HOLES[l.a], hb = board.HOLES[l.b];
      return ha && hb && ha.half !== hb.half && ha.half !== 'supply' && hb.half !== 'supply';
    });
    var map = {
      'LED seated': c.led > 0,
      'Resistor seated': c.resistor > 0,
      'SRC+ tied to the board': attach('SRC+').length > 0,
      'SRC− tied to the board': attach('SRC-').length > 0,
      'LED straddles the centre channel': straddles
    };
    return ch.objectives.map(function (label) {
      return { label: label, done: !!map[label] };
    });
  }

  function renderObjectives() {
    el.objectives.innerHTML = objectiveState().map(function (o) {
      return '<li class="' + (o.done ? 'done' : '') + '">' +
        '<span class="obj-box" aria-hidden="true">' + (o.done ? '&#10003;' : '') + '</span>' +
        '<span>' + o.label + '</span></li>';
    }).join('');
  }

  /* ---- bin / tools ---------------------------------------------------- */

  function remaining(type) {
    var bin = state.challenge.bin[type];
    if (bin == null) return Infinity;
    return bin - counts()[type];
  }

  function renderBin() {
    ['led', 'resistor', 'wire'].forEach(function (type) {
      var btn = el.tools[type];
      var left = remaining(type);
      btn.querySelector('.part-count').textContent = left === Infinity ? '∞' : left;
      btn.classList.toggle('empty', left <= 0);
      btn.disabled = left <= 0 && state.tool !== type;
      btn.setAttribute('aria-pressed', String(state.tool === type));
    });
    el.tools.remove.setAttribute('aria-pressed', String(state.tool === 'remove'));
    el.svg.classList.toggle('tool-armed', !!state.tool);
  }

  function setStatus(text, cls) {
    el.status.textContent = text;
    el.status.className = 'probe-status' + (cls ? ' ' + cls : '');
  }

  function idleStatus() {
    if (state.tool === 'remove') setStatus('REMOVE armed — click a part or one of its holes.');
    else if (state.tool) setStatus(state.tool.toUpperCase() + ' — ' + TOOL_HINT[state.tool][0]);
    else setStatus('Pick a part, or hover a hole to probe the node. Click a seated LED to flip it.');
  }

  function setTool(tool) {
    if (state.tool === tool) tool = null;
    if (tool && tool !== 'remove' && remaining(tool) <= 0) return;
    state.tool = tool;
    state.pending = null;
    layers.ghost.innerHTML = '';
    renderBin();
    idleStatus();
  }

  /* ---- placement ------------------------------------------------------ */

  function canSeat(type, holeId) {
    var h = board.HOLES[holeId];
    if (!h) return false;
    if (h.row === 'SRC' && type !== 'wire') return false;
    return true;
  }

  /* Jacket colour follows bench convention: copper for anything on the
     positive side, grey for the return, cycling colours for signal runs. */
  function wireColourFor(a, b) {
    function side(h, rails) {
      var hole = board.HOLES[h];
      return h === 'SRC' + rails.sign || (hole && rails.rows.indexOf(hole.row) !== -1);
    }
    var pos = [a, b].some(function (h) { return side(h, { sign: '+', rows: ['TP', 'BP'] }); });
    var neg = [a, b].some(function (h) { return side(h, { sign: '-', rows: ['TN', 'BN'] }); });
    if (pos && !neg) return 0;
    if (neg && !pos) return 2;
    return [1, 3, 4][state.wireColour++ % 3];
  }

  function place(type, a, b) {
    snapshot();
    var c = { id: 'c' + (++state.seq), type: type, a: a, b: b };
    if (type === 'resistor') c.ohms = state.challenge.resistorOhms;
    if (type === 'wire') c.colour = wireColourFor(a, b);
    state.components.push(c);
    deEnergise();
    log('BLD', type.toUpperCase() + ' seated ' + board.label(a) + ' → ' + board.label(b));
    afterEdit();
    if (remaining(type) <= 0) setTool(null);
  }

  function removeAt(holeId) {
    var hits = attach(holeId);
    if (!hits.length) return;
    removeComponent(hits[hits.length - 1].id);
  }

  function removeComponent(id) {
    var c = state.components.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    snapshot();
    state.components = state.components.filter(function (x) { return x.id !== id; });
    deEnergise();
    log('BLD', c.type.toUpperCase() + ' removed from ' + board.label(c.a) + ' → ' + board.label(c.b));
    afterEdit();
  }

  function flipLed(id) {
    var c = state.components.filter(function (x) { return x.id === id && x.type === 'led'; })[0];
    if (!c) return;
    snapshot();
    var t = c.a; c.a = c.b; c.b = t;
    deEnergise();
    log('BLD', 'LED reversed — anode now ' + board.label(c.a));
    afterEdit();
  }

  function onHoleClick(holeId) {
    if (state.tool === 'remove') { removeAt(holeId); return; }

    if (!state.tool) {
      var led = attach(holeId).filter(function (c) { return c.type === 'led'; })[0];
      if (led) flipLed(led.id);
      return;
    }

    if (!canSeat(state.tool, holeId)) {
      setStatus('A ' + state.tool + ' leg cannot sit on a supply post — use a jumper.', 'bad');
      return;
    }

    if (!state.pending) {
      state.pending = { tool: state.tool, hole: holeId };
      renderGhost(null);
      setStatus(state.tool.toUpperCase() + ' — ' + TOOL_HINT[state.tool][1] +
        ' · first leg at ' + board.label(holeId));
      return;
    }
    if (state.pending.hole === holeId) {
      state.pending = null;
      layers.ghost.innerHTML = '';
      idleStatus();
      return;
    }
    var first = state.pending.hole;
    state.pending = null;
    layers.ghost.innerHTML = '';
    place(state.tool, first, holeId);
    idleStatus();
  }

  function afterEdit() {
    renderComponents();
    renderBin();
    renderObjectives();
    updateProbe(null);
  }

  /* ---- probe ---------------------------------------------------------- */

  function updateProbe(holeId) {
    if (!holeId) { el.probe.textContent = '—'; return; }
    var uf = circuit.buildNets(state.components);
    var names = circuit.nodeNames(state.components, uf);
    var root = uf.find(holeId);
    var name = names[root];
    var ties = state.components.filter(function (c) {
      return uf.find(c.a) === root || uf.find(c.b) === root;
    }).length;
    el.probe.textContent = board.label(holeId) + '  ·  node ' + (name || 'floating') +
      '  ·  ties ' + ties;
  }

  /* ---- power cycle ---------------------------------------------------- */

  function deEnergise() {
    if (!state.energised) return;
    state.energised = false;
    state.result = null;
    state.damaged = {};
    el.power.classList.remove('on');
    el.power.querySelector('.btn-label').textContent = 'POWER ON';
    el.svg.classList.remove('energised');
    $('psu-lamp').classList.remove('on');
    setReadout({ vcc: 0, current: 0, vled: 0, vres: 0, ohms: 0, power: 0 }, false);
    el.verdict.className = 'verdict';
    el.verdict.textContent = '';
    renderComponents();
  }

  function shake() {
    el.boardWrap.classList.remove('shake');
    void el.boardWrap.offsetWidth;
    el.boardWrap.classList.add('shake');
  }

  function energise() {
    if (state.energised) { deEnergise(); idleStatus(); return; }

    state.energised = true;
    el.power.classList.add('on');
    el.power.querySelector('.btn-label').textContent = 'POWER OFF';
    el.svg.classList.add('energised');
    $('psu-lamp').classList.add('on');

    var res = circuit.analyze(state.components, state.challenge);
    state.result = res;
    state.damaged = {};
    (res.damaged || []).forEach(function (id) { state.damaged[id] = true; });

    if (!state.solved) state.attempts++;

    logRule();
    log('SYS', 'rail energised · ' + state.challenge.supply.toFixed(2) + ' V · attempt ' +
      n2(state.attempts), 'sys');

    var uf = circuit.buildNets(state.components);
    var nodes = {};
    state.components.forEach(function (c) { nodes[uf.find(c.a)] = 1; nodes[uf.find(c.b)] = 1; });
    var c = counts();
    log('NET', 'nodes ' + Object.keys(nodes).length + ' · elements ' + (c.led + c.resistor) +
      ' · jumpers ' + c.wire);

    if (res.ok) {
      log('OK', res.headline, 'ok');
      res.lines.forEach(function (l) { log('', l, 'ok-sub'); });
      if (!state.solved) {
        state.solved = true;
        log('SYS', 'challenge ' + state.challenge.id + ' complete', 'sys');
      }
      el.verdict.className = 'verdict good';
      el.verdict.textContent = 'LED EMITTING — ' + state.challenge.id + ' COMPLETE';
      el.next.hidden = false;
      setStatus('Loop closed. ' + res.lines[0], 'good');
    } else {
      log('ERR', res.headline, 'err');
      res.lines.forEach(function (l) { log('', l, 'err-sub'); });
      state.faults.push({ code: res.code, tier: 1, challenge: state.challenge.id, t: Date.now() });
      el.verdict.className = 'verdict bad';
      el.verdict.textContent = res.headline;
      setStatus(res.headline + ' — LED stays dark.', 'bad');
      shake();
    }

    setReadout(res.metrics || { vcc: 0, current: 0, vled: 0, vres: 0, ohms: 0, power: 0 }, true);
    setTrace();
    renderComponents();
  }

  /* ---- challenge lifecycle -------------------------------------------- */

  function loadChallenge(index, opts) {
    var list = CC.challenges.TIER1;
    state.variantIndex = Math.max(0, Math.min(list.length - 1, index));
    var ch = list[state.variantIndex];
    state.challenge = ch;
    state.wireColour = 0;
    state.components = ch.preplaced.map(function (p) {
      /* a typo'd hole would silently open the loop — surface it instead */
      [p.a, p.b].forEach(function (h) {
        if (!board.HOLES[h]) console.error(ch.id + ': unknown hole "' + h + '"');
      });
      var c = { id: 'c' + (++state.seq), type: p.type, a: p.a, b: p.b };
      if (p.ohms) c.ohms = p.ohms;
      if (p.type === 'wire') c.colour = wireColourFor(p.a, p.b);
      return c;
    });
    state.tool = null;
    state.pending = null;
    state.energised = false;
    state.solved = false;
    state.result = null;
    state.damaged = {};
    if (!opts || !opts.keepTrace) {
      state.attempts = 0;
      state.faults = [];
      state.hintsRequested = 0;
    }
    state.startedAt = Date.now();
    state.undo = [];

    el.chTitle.textContent = ch.name;
    el.chId.textContent = ch.id;
    el.chBrief.textContent = ch.brief;
    el.next.hidden = true;
    el.verdict.className = 'verdict';
    el.verdict.textContent = '';
    $('psu-volts').textContent = ch.supply.toFixed(2) + ' V';
    el.power.classList.remove('on');
    el.power.querySelector('.btn-label').textContent = 'POWER ON';
    el.svg.classList.remove('energised');
    $('psu-lamp').classList.remove('on');

    el.dots.querySelectorAll('.dot').forEach(function (d, i) {
      d.classList.toggle('active', i === state.variantIndex);
      d.classList.toggle('cleared', i < state.variantIndex);
    });

    el.log.innerHTML = '';
    log('SYS', 'CircuitCoach · tier 1 · ' + ch.id + ' "' + ch.name + '"', 'sys');
    log('SYS', 'supply ' + ch.supply.toFixed(2) + ' V · LED Vf ' + circuit.LED.vf.toFixed(2) +
      ' V · I_max ' + (circuit.LED.imax * 1000).toFixed(0) + ' mA', 'sys');
    log('SYS', 'adaptive tutor OFFLINE — diagnostic instrumentation only', 'dim');

    setReadout({ vcc: 0, current: 0, vled: 0, vres: 0, ohms: 0, power: 0 }, false);
    setTrace();
    afterEdit();
    idleStatus();
  }

  function nextChallenge() {
    if (state.variantIndex + 1 < CC.challenges.TIER1.length) loadChallenge(state.variantIndex + 1);
    else {
      log('SYS', 'tier 1 cleared — tiers 2 and 3 not built yet', 'sys');
      el.verdict.className = 'verdict good';
      el.verdict.textContent = 'TIER 1 CLEARED';
      el.next.hidden = true;
    }
  }

  function clearBoard() {
    snapshot();
    state.components = [];
    state.wireColour = 0;
    deEnergise();
    log('BLD', 'board cleared');
    afterEdit();
  }

  function undo() {
    if (!state.undo.length) return;
    state.components = state.undo.pop();
    deEnergise();
    log('BLD', 'undo');
    afterEdit();
  }

  /* ---- keyboard ------------------------------------------------------- */

  function setFocusHole(id) {
    if (!board.HOLES[id]) return;
    state.focusHole = id;
    var target = layers.hits.querySelector('[data-hole="' + CSS.escape(id) + '"]');
    layers.hits.querySelectorAll('.hole-hit').forEach(function (c) { c.setAttribute('tabindex', '-1'); });
    if (target) { target.setAttribute('tabindex', '0'); target.focus(); }
    updateProbe(id);
  }

  function onKey(e) {
    var inHole = document.activeElement && document.activeElement.classList &&
      document.activeElement.classList.contains('hole-hit');

    if (e.key === 'Escape') {
      if (state.pending) { state.pending = null; layers.ghost.innerHTML = ''; idleStatus(); }
      else setTool(null);
      return;
    }
    if (inHole) {
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (d) {
        var nxt = board.neighbour(state.focusHole, d[0], d[1]);
        if (nxt) { e.preventDefault(); setFocusHole(nxt); }
        return;
      }
      if (e.key === 'Enter') { e.preventDefault(); onHoleClick(state.focusHole); return; }
    }
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    var k = e.key.toLowerCase();
    if (k === 'l') setTool('led');
    else if (k === 'r') setTool('resistor');
    else if (k === 'w') setTool('wire');
    else if (k === 'x') setTool('remove');
    else if (k === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); }
    else if (e.key === ' ' && !inHole) { e.preventDefault(); energise(); }
  }

  /* ---- boot ----------------------------------------------------------- */

  function boot() {
    el.svg = $('board');
    el.boardWrap = $('board-wrap');
    el.log = $('log');
    el.probe = $('probe-node');
    el.status = $('probe-status');
    el.verdict = $('verdict');
    el.power = $('btn-power');
    el.next = $('btn-next');
    el.objectives = $('objectives');
    el.chTitle = $('ch-title');
    el.chId = $('ch-id');
    el.chBrief = $('ch-brief');
    el.dots = $('ch-dots');
    el.tools = {
      led: $('tool-led'),
      resistor: $('tool-resistor'),
      wire: $('tool-wire'),
      remove: $('tool-remove')
    };

    layers = board.render(el.svg);

    layers.hits.addEventListener('click', function (e) {
      var id = e.target.getAttribute('data-hole');
      if (id) onHoleClick(id);
    });
    layers.hits.addEventListener('mouseover', function (e) {
      var id = e.target.getAttribute('data-hole');
      if (id) { e.target.classList.add('hover'); updateProbe(id); }
    });
    layers.hits.addEventListener('mouseout', function (e) {
      e.target.classList.remove('hover');
      updateProbe(null);
    });
    layers.hits.addEventListener('focusin', function (e) {
      var id = e.target.getAttribute('data-hole');
      if (id) { state.focusHole = id; updateProbe(id); }
    });

    layers.components.addEventListener('click', function (e) {
      var g = e.target.closest('.cmp');
      if (!g) return;
      var id = g.getAttribute('data-cmp');
      if (state.tool === 'remove') removeComponent(id);
      else if (!state.tool) flipLed(id);
    });

    el.svg.addEventListener('mousemove', function (e) {
      if (state.pending) renderGhost(svgPoint(e));
    });
    el.svg.addEventListener('mouseleave', function () {
      if (state.pending) layers.ghost.innerHTML = '';
    });

    el.tools.led.addEventListener('click', function () { setTool('led'); });
    el.tools.resistor.addEventListener('click', function () { setTool('resistor'); });
    el.tools.wire.addEventListener('click', function () { setTool('wire'); });
    el.tools.remove.addEventListener('click', function () { setTool('remove'); });
    $('btn-clear').addEventListener('click', clearBoard);
    $('btn-undo').addEventListener('click', undo);
    el.power.addEventListener('click', energise);
    el.next.addEventListener('click', nextChallenge);
    $('btn-restart').addEventListener('click', function () { loadChallenge(state.variantIndex); });

    el.dots.querySelectorAll('.dot').forEach(function (d, i) {
      d.addEventListener('click', function () { loadChallenge(i); });
    });

    document.addEventListener('keydown', onKey);

    loadChallenge(0);
    setInterval(tickClock, 1000);

    /* one tab stop into the grid, arrows move from there */
    var first = layers.hits.querySelector('[data-hole="A1"]');
    if (first) first.setAttribute('tabindex', '0');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
