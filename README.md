# CircuitCoach

Browser-based embedded systems learning simulator for the 2026 IEEE Metaverse
Grand Challenge (Advanced Learning). Build circuits on a virtual breadboard; an
adaptive tutor watches the specific mistakes you make.

**Current state: all three tiers plus a working AI tutor.** See
[circuitcoach_project_spec.md](circuitcoach_project_spec.md) for the full brief.

## Competition

![2026 IEEE Metaverse Grand Challenge](https://metaversereality.ieee.org/wp-content/uploads/2026/04/2026-competition_v2.jpg)

CircuitCoach was built for, and has been submitted to, the **2026 IEEE Metaverse
Grand Challenge for Simulation-Based Learning**, sponsored by IEEE Metaverse,
IEEE Future Directions, IEEE Young Professionals, and IEEE Smart Cities. It is
entered under the **Advanced Learning in Educational or Classroom Environment**
theme.

Put broadly: the challenge looks for simulated environments that teach a real
subject more effectively than conventional materials manage, and it sorts entries
into several application themes. The weight sits on work that actually runs and
can show its educational value, not on concepts or mockups.

That emphasis is why this repository looks the way it does. The simulator is
deterministic and behaves like the hardware it stands in for, so a learner's
mistake produces the same reading a real bench would give them. The AI layer is
kept narrow on purpose: it words an explanation of the specific fault a learner
just made, and it never decides whether the circuit is correct.

For the official rules, themes, judging criteria, and dates, see the competition
page rather than relying on the summary above:
<https://metaversereality.ieee.org/competition/>

## Running it

No build step and no server required: open `index.html` directly, or serve the
folder statically:

```
python3 -m http.server 8000    # then http://localhost:8000
```

Scripts are classic `<script>` tags rather than ES modules specifically so that
`file://` works, which matters when recording the demo.

## Tier 1: polarity and completeness

| ID | Name | Tests |
|---|---|---|
| T1-A | Light it up | Build the whole loop from an empty board |
| T1-B | Backwards on the bench | Ships prewired with the LED reversed: find and fix it |
| T1-C | Across the channel | Same loop, but the LED must straddle the centre channel |

## Tier 2: sizing the resistor

Same circuit, but the resistor value is now the answer. Each variant states a
supply voltage, a forward voltage and the 20 mA rating carried over from Tier 1,
and the learner picks from real E12 stock, 100, 150, 220, 330, 470 Ω, rather
than typing a number.

| ID | Name | Supply | V_F | Answer | Ships as |
|---|---|---|---|---|---|
| T2-A | Size it right | 5 V | 1.80 V | 220 Ω | Rails fed, nothing fitted |
| T2-B | Nine volts, same part | 9 V | 2.00 V | 470 Ω | Prewired 220 Ω: overcurrent |
| T2-C | Different emitter | 5 V | 3.40 V | 100 Ω | Prewired 220 Ω: under-driven |

**The pass condition is a band, not a single number**: the loop must sit between
65% and 100% of the LED's rated current. That is stated up front in the brief and
in the Device Spec panel, so it is a target rather than something to guess at.
Each variant is tuned so exactly one stock value lands inside it: 220 Ω for A,
470 Ω for B, 100 Ω for C. T2-C is deliberately the same board as T2-B with a
different emitter, so the answer cannot be carried over.

Both failure directions run through the physics rather than a lookup:

- **Undersized** reuses Tier 1's `no_current_limit` code, scaled by how far over
  rating it lands. Past 2× the junction goes and the LED renders dark and
  cracked, exactly as the no-resistor case already did. Between 1× and 2× it
  stays lit but renders white-hot, outlined in brick, and reports as outside the
  safe operating area: the same fault path, proportionally less severe.
- **Oversized** reports `under_driven`: the LED lights, but visibly dim, with a
  duller dome and a smaller glow scaled off the actual current.

Picking a value with a resistor already seated swaps it in place, which is how
the diagnostic variants are meant to be worked. Values render with their real
E12 colour bands, so a swap is visible on the board.

## Tier 3: digital input and conditional logic

A logic block docks to the left of the board with two terminals, `IN` and `OUT`.
Its sketch is fixed and stated on the module itself: **OUT = IN**, it drives the
LED while IN reads HIGH. The output side (OUT → 220 Ω → LED → SRC−) ships wired
in every variant, so the tier is about the input network.

| ID | Name | Condition | Ships as |
|---|---|---|---|
| T3-A | On while held | LED on while HELD | Output side only: build the input |
| T3-B | Nothing holds the pin | LED on while HELD | Button fitted, no pull resistor |
| T3-C | On while released | LED on while RELEASED | T3-A's input network, now wrong |

Because the sketch never changes, the two conditions need opposite wiring, and
that is the whole lesson:

- **on while held** → button to the **+ rail**, **pull-down** to the − rail
- **on while released** → button to the **− rail**, **pull-up** to the + rail

T3-C ships carrying T3-A's answer, so it cannot be copied forward: it has to be
reasoned through and rebuilt the other way round.

### Floating inputs are a real fault, not a hint

A button alone only connects IN to a rail while it is held. Released, IN reaches
neither rail and has no defined level. The solver measures the resistance from IN
to each rail in **both** button states and reports what it finds:

```
INPUT INDETERMINATE
  With the button released, IN reaches neither rail.
  R to SRC+ = open · R to SRC− = open.
  V_IN undefined · level resolves only while held.
```

That is `input_floating`. It never says "add a pull resistor": the two
resistance readings are the measurement a learner would take at the bench.

The other logic faults are `input_stuck` (IN reads the same level in both button
states, so the button changes nothing), `logic_inverted` (the LED responds
backwards to the stated condition), and `no_button`. Faults in the output branch
still surface under their Tier 1/2 codes, because that branch is analysed by the
same solver with LOGIC OUT as its source instead of the bench supply.

The button is a switch rather than a component: closed it is folded into the
netlist as bare copper, open it is absent. Every downstream check works
without special cases: shorts, path search, level resolution. Press it with `H`,
the panel control, or by clicking it on the board. Grading always evaluates both
states, so probing with the button never changes the verdict or costs an attempt.

## Building

Build by clicking a part in the bin, then clicking its two holes. Keyboard:
`L` / `R` / `W` / `B` arm the LED, resistor, jumper and button, `X` removes,
`H` holds the button, `Esc` cancels, `Ctrl+Z` undoes, `Space` cycles power.
Arrow keys walk the hole grid and `Enter` selects, so a circuit can be built
without a mouse. Clicking a seated LED flips its polarity; clicking a seated
button presses it.

Press **POWER ON** to test. Anything that does not satisfy the tier's condition
leaves the LED dark, shakes the board, and prints the measurement to the log.

### Faults it distinguishes

Structural: `no_led`, `no_resistor`, `no_button`, `supply_open`, `open_circuit`,
`short_circuit`, `led_shorted`, `resistor_shorted`, `led_bypassed`,
`led_not_in_path`.

Electrical: `reversed_polarity`, `no_current_limit`, `under_driven`.

Constraint and logic: `led_not_straddling`, `input_floating`, `input_stuck`,
`logic_inverted`.

These codes are the tutor's input vocabulary. Every wrong attempt appends
`{code, tier, challenge, t}` to the session trace, alongside attempt count, hints
requested and time on task. Read it with `CC.session.trace()`: that call is the
hint engine's entry point, so the escalation logic in spec §4 does not need to
reach into app internals:

```js
CC.session.trace()
// { tier: 2, challenge: 'T2-B', attempts: 3, hintsRequested: 0,
//   faults: [{ code: 'no_current_limit', tier: 2, challenge: 'T2-B', t: … }],
//   secondsOnTask: 74 }
```

**The simulator's own output never gives hints.** It speaks in instrument voice:
"CONTINUITY: OPEN", "V_LED = −5.00 V · I = 0.00 mA", "I = 31.82 mA against a
20 mA rating (159%)", never "try a bigger resistor". Those are measurements a
learner would get from a real bench. Tutoring is strictly the tutor's job, it
arrives on its own log line, and per spec §4 the first wrong attempt gets none.

## Layout

```
index.html          markup and panel structure
css/main.css        design tokens and all styling
js/board.js         breadboard geometry, static SVG, keyboard grid navigation
js/circuit.js       netlist extraction, path search, fault classification
js/challenges.js    variant definitions per tier
js/app.js           placement, power cycle, serial log, session trace
tests/engine.js     solver tests for all three tiers (node, no deps)
tests/ui.js         browser tests driving the real DOM in headless Chrome
tests/live-hint.js  end to end check against a live proxy and real Gemini call
server/app.py       Flask hint proxy, loads the key from .env
requirements.txt    Flask, python-dotenv
```

## Tests

```
node tests/engine.js     86 assertions, pure logic, no browser
node tests/ui.js        111 assertions, real clicks in headless Chrome
node tests/live-hint.js  end to end against a running proxy and a real
                         Gemini call, so it spends quota and is separate
```

`tests/ui.js` finds Chrome on the usual paths; override with `CHROME=/path/to/chrome`.
Pass `--keep` to leave the generated pages in `tests/.tmp` for inspection.

### How the solver works

Holes are unioned into nets: five holes per terminal-strip column, one strip per
power rail, top and bottom rails independent (as on real hardware). Jumpers union
their endpoints; the LED and resistor stay as edges between nets. Every simple
path from `SRC+` to `SRC−` is enumerated, then classified: forward-biased,
reverse-biased, or bypassing the LED entirely. The graph is a handful of parts,
so exhaustive search is instant and, more importantly, never surprises you on
camera.

Board holes are `A1`–`J18` on the strips, `TP`/`TN`/`BP`/`BN` on the rails.
Rails skip every sixth column, which is the real groups-of-five gap: so `TP6`
does not exist. Preplaced challenge components are validated against the hole map
at load and log an error if a hole id is wrong.

## Design

Palette and type follow spec §5: PCB green ground (`#14332B`), copper accent
(`#C08552`), signal amber for the live/lit state, error brick used only for
faults. Monospace (IBM Plex Mono) for every readout, the tutor log, the
serial instrumentation, the probe, so it reads like the serial monitor learners
already use. Display type is Chakra Petch, body is IBM Plex Sans. No gradients,
no accent border bars, no numbered section markers.

Device parameters are per challenge (`led: { vf, imax, label, tint }`), falling
back to the Tier 1 red LED when unstated, so adding a variant with a different
emitter is a data change rather than a code change.

## The adaptive tutor

The escalation decision is deterministic in the browser, per spec §4; the model
is used only to word the hint. `hintLevel()` reads the fault trace:

| Faults on this challenge | Behaviour |
|---|---|
| 1 | Visual feedback only, no hint |
| 2, same fault code | Level 2: Socratic question, does not state the fix |
| 2, a different code | Silent again: a new fault type gets one free attempt |
| 3 | Level 3: names the component, terminal or value |
| 4+ | Level 4: states the fix plus one line of why |

Hints render in the tutor log in body type against an amber rule, so they read
as the one place the panel speaks in sentences rather than measurements.

### Backend

`server/app.py` is a small Flask proxy. The key never reaches the browser.

```
pip install -r requirements.txt      # Flask, python-dotenv
echo "GEMINI_API_KEY=your-key" > .env
python server/app.py                 # http://127.0.0.1:5000
```

It loads `.env` with `python-dotenv`, exposes `POST /api/hint` and
`GET /api/health`, and also serves the static site so the page and the API share
an origin. The front end probes `/api/health` on boot and flips the panel header
to ONLINE with the model name; with no backend running it stays OFFLINE and the
simulator works exactly as before, so nothing depends on the network.

`CC_TUTOR_BASE` overrides endpoint discovery: a string pins it, `null` disables
the tutor. The test suite sets `null` so it never spends API quota.

**Model selection is a fallback chain, not one name.** Gemini's ListModels
advertises models a given key cannot actually call: `gemini-2.5-flash` returns
404 "no longer available to new users" on a new free-tier key, and most others
return 429. The proxy tries `gemini-flash-latest` first and falls through.
`GEMINI_MODEL` pins one if you'd rather. These are thinking models and reasoning
tokens count against `maxOutputTokens`, so the cap is 2048; at 400 the thinking
consumed the budget and hints arrived truncated mid-sentence.

## Not built yet

Spec §4's later rungs: flagging a concept for reinforcement after a level 4 hint,
inserting a bonus challenge before advancing, and the confidence indicator for
fast clean runs.
