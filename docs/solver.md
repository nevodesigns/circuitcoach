# Circuit Solver

The solver represents the virtual breadboard as an electrical graph.

Breadboard holes are grouped into electrical nets. Jumpers connect nets.
LEDs and resistors are represented as electrical edges between nets.

The solver can identify:

- open circuits
- shorts
- reversed polarity
- LED bypasses
- missing current limiting
- under-driven LEDs
- floating digital inputs
- stuck inputs
- inverted logic

The solver also calculates instrument-style readings such as voltage, current,
resistance and power.

The same deterministic engine is used by the browser UI and the test suite.
