# CircuitCoach

Browser-based embedded systems learning simulator for the 2026 IEEE Metaverse
Grand Challenge (Advanced Learning). Build circuits on a virtual breadboard; an
adaptive tutor watches the specific mistakes you make.

**Current state: Tier 1 scaffold, deterministic, no AI.** See
[circuitcoach_project_spec.md](circuitcoach_project_spec.md) for the full brief.

## Running it

No build step and no server required — open `index.html` directly, or serve the
folder statically:

```
python3 -m http.server 8000    # then http://localhost:8000
```

Scripts are classic `<script>` tags rather than ES modules specifically so that
`file://` works, which matters when recording the demo.

## What Tier 1 does

Three challenge variants, all testing polarity and circuit completeness:

| ID | Name | Tests |
|---|---|---|
| T1-A | Light it up | Build the whole loop from an empty board |
| T1-B | Backwards on the bench | Ships prewired with the LED reversed — find and fix it |
| T1-C | Across the channel | Same loop, but the LED must straddle the centre channel |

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
`led_bypassed`, `led_not_in_path`, `led_not_straddling`.

These codes are the tutor's input vocabulary. `state.faults` already records
`{code, tier, challenge, t}` per wrong attempt, alongside attempt count, hints
requested and time on task — the escalation logic in spec §4 reads that trace
without needing a rewrite.

**Tier 1 gives no hints, by design.** The log speaks in instrument voice —
"CONTINUITY: OPEN", "V_LED = −5.00 V · I = 0.00 mA" — never "try flipping the
LED". Those are measurements a learner would get from a real bench, not tutoring.
Per spec §4 the first wrong attempt gets visual feedback only; hint generation
attaches at Tier 2.

## Layout

```
index.html          markup and panel structure
css/main.css        design tokens and all styling
js/board.js         breadboard geometry, static SVG, keyboard grid navigation
js/circuit.js       netlist extraction, path search, fault classification
js/challenges.js    Tier 1 variant definitions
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

## Not built yet

Tier 2 (resistor sizing), Tier 3 (button and conditional logic), the Flask LLM
proxy, and hint generation. The tutor log panel and session trace are in place
and wired to real state, so Tier 2 attaches to them rather than replacing them.
