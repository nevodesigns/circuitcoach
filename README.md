# CircuitCoach

Browser-based embedded systems learning simulator for the 2026 IEEE Metaverse
Grand Challenge (Advanced Learning). Build circuits on a virtual breadboard; an
adaptive tutor watches the specific mistakes you make.

**Current state: Tiers 1 and 2, deterministic, no AI.** See
[circuitcoach_project_spec.md](circuitcoach_project_spec.md) for the full brief.

## Running it

No build step and no server required — open `index.html` directly, or serve the
folder statically:

```
python3 -m http.server 8000    # then http://localhost:8000
```

Scripts are classic `<script>` tags rather than ES modules specifically so that
`file://` works, which matters when recording the demo.

## Tier 1 — polarity and completeness

| ID | Name | Tests |
|---|---|---|
| T1-A | Light it up | Build the whole loop from an empty board |
| T1-B | Backwards on the bench | Ships prewired with the LED reversed — find and fix it |
| T1-C | Across the channel | Same loop, but the LED must straddle the centre channel |

## Tier 2 — sizing the resistor

Same circuit, but the resistor value is now the answer. Each variant states a
supply voltage, a forward voltage and the 20 mA rating carried over from Tier 1,
and the learner picks from real E12 stock — 100, 150, 220, 330, 470 Ω — rather
than typing a number.

| ID | Name | Supply | V_F | Answer | Ships as |
|---|---|---|---|---|---|
| T2-A | Size it right | 5 V | 1.80 V | 220 Ω | Rails fed, nothing fitted |
| T2-B | Nine volts, same part | 9 V | 2.00 V | 470 Ω | Prewired 220 Ω — overcurrent |
| T2-C | Different emitter | 5 V | 3.40 V | 100 Ω | Prewired 220 Ω — under-driven |

**The pass condition is a band, not a single number**: the loop must sit between
65% and 100% of the LED's rated current. That is stated up front in the brief and
in the Device Spec panel, so it is a target rather than something to guess at.
Each variant is tuned so exactly one stock value lands inside it — 220 Ω for A,
470 Ω for B, 100 Ω for C. T2-C is deliberately the same board as T2-B with a
different emitter, so the answer cannot be carried over.

Both failure directions run through the physics rather than a lookup:

- **Undersized** reuses Tier 1's `no_current_limit` code, scaled by how far over
  rating it lands. Past 2× the junction goes and the LED renders dark and
  cracked, exactly as the no-resistor case already did. Between 1× and 2× it
  stays lit but renders white-hot, outlined in brick, and reports as outside the
  safe operating area — the same fault path, proportionally less severe.
- **Oversized** reports `under_driven`: the LED lights, but visibly dim, with a
  duller dome and a smaller glow scaled off the actual current.

Picking a value with a resistor already seated swaps it in place, which is how
the diagnostic variants are meant to be worked. Values render with their real
E12 colour bands, so a swap is visible on the board.

Build by clicking a part in the bin, then clicking its two holes. Keyboard:
`L` / `R` / `W` arm the LED, resistor and jumper, `X` removes, `Esc` cancels,
`Ctrl+Z` undoes, `Space` cycles power. Arrow keys walk the hole grid and `Enter`
selects, so a circuit can be built without a mouse. Clicking a seated LED flips
its polarity.

Press **POWER ON** to test. Correct polarity plus a closed, current-limited loop
lights the LED. Anything else leaves it dark, shakes the board, and prints the
measurement to the log.

### Faults it distinguishes

`no_led`, `no_resistor`, `supply_open`, `short_circuit`, `led_shorted`,
`resistor_shorted`, `open_circuit`, `reversed_polarity`, `no_current_limit`,
`under_driven`, `led_bypassed`, `led_not_in_path`, `led_not_straddling`.

These codes are the tutor's input vocabulary. Every wrong attempt appends
`{code, tier, challenge, t}` to the session trace, alongside attempt count, hints
requested and time on task. Read it with `CC.session.trace()` — that call is the
hint engine's entry point, so the escalation logic in spec §4 does not need to
reach into app internals:

```js
CC.session.trace()
// { tier: 2, challenge: 'T2-B', attempts: 3, hintsRequested: 0,
//   faults: [{ code: 'no_current_limit', tier: 2, challenge: 'T2-B', t: … }],
//   secondsOnTask: 74 }
```

**No hints anywhere yet, by design.** The log speaks in instrument voice —
"CONTINUITY: OPEN", "V_LED = −5.00 V · I = 0.00 mA", "I = 31.82 mA against a
20 mA rating (159%)" — never "try a bigger resistor". Those are measurements a
learner would get from a real bench, not tutoring. Per spec §4 the first wrong
attempt gets visual feedback only; hint generation attaches to this trace next.

## Layout

```
index.html          markup and panel structure
css/main.css        design tokens and all styling
js/board.js         breadboard geometry, static SVG, keyboard grid navigation
js/circuit.js       netlist extraction, path search, fault classification
js/challenges.js    variant definitions per tier
js/app.js           placement, power cycle, serial log, session trace
```

### How the solver works

Holes are unioned into nets: five holes per terminal-strip column, one strip per
power rail, top and bottom rails independent (as on real hardware). Jumpers union
their endpoints; the LED and resistor stay as edges between nets. Every simple
path from `SRC+` to `SRC−` is enumerated, then classified — forward-biased,
reverse-biased, or bypassing the LED entirely. The graph is a handful of parts,
so exhaustive search is instant and, more importantly, never surprises you on
camera.

Board holes are `A1`–`J18` on the strips, `TP`/`TN`/`BP`/`BN` on the rails.
Rails skip every sixth column, which is the real groups-of-five gap — so `TP6`
does not exist. Preplaced challenge components are validated against the hole map
at load and log an error if a hole id is wrong.

## Design

Palette and type follow spec §5: PCB green ground (`#14332B`), copper accent
(`#C08552`), signal amber for the live/lit state, error brick used only for
faults. Monospace (IBM Plex Mono) for every readout — the tutor log, the serial
instrumentation, the probe — so it reads like the serial monitor learners
already use. Display type is Chakra Petch, body is IBM Plex Sans. No gradients,
no accent border bars, no numbered section markers.

Device parameters are per challenge (`led: { vf, imax, label, tint }`), falling
back to the Tier 1 red LED when unstated, so adding a variant with a different
emitter is a data change rather than a code change.

## Not built yet

Tier 3 (button and conditional logic), the Flask LLM proxy, and hint generation.
The tutor log panel and `CC.session.trace()` are in place and wired to real
state, so the hint engine attaches to them rather than replacing them.
