# CircuitCoach

[![Tests](https://github.com/nevodesigns/circuitcoach/actions/workflows/test.yml/badge.svg)](https://github.com/nevodesigns/circuitcoach/actions/workflows/test.yml)
[![CodeQL](https://github.com/nevodesigns/circuitcoach/actions/workflows/codeql.yml/badge.svg)](https://github.com/nevodesigns/circuitcoach/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Open-source embedded systems learning simulator with a deterministic virtual
breadboard, circuit analysis, instrument-style measurements, and optional AI
tutoring.**

**Live demo:** https://circuitcoach.vercel.app

## What is CircuitCoach?

CircuitCoach is a browser-based simulator for learning embedded systems and
basic electronics.

You build circuits on a virtual breadboard, observe electrical measurements,
diagnose faults, and progress through increasingly difficult circuit-building
tasks.

The simulator works without an AI service.

The optional AI tutor only explains a fault that the deterministic simulator
has already identified.

## Why CircuitCoach?

Physical electronics equipment can be expensive, difficult to share, and
unavailable when a learner needs practice.

CircuitCoach gives learners a repeatable environment where they can build,
make mistakes, inspect measurements, diagnose faults, correct their circuits,
and try again.

## Features

- Virtual breadboard
- LED, resistor, jumper, and button components
- Deterministic circuit solver
- Polarity and continuity analysis
- Ohm's-law resistor sizing
- E12 resistor selection
- Digital input and pull-up/pull-down exercises
- Floating-input detection
- Instrument-style measurements
- Keyboard-accessible circuit building
- Session traces
- Deterministic tutor escalation
- Optional AI-generated hint wording
- Browser and solver test suites

## Learning tiers

### Tier 1 — Polarity and completeness

Learners build complete LED circuits and diagnose:

- missing connections
- reversed polarity
- open circuits
- shorts
- LED bypass paths
- incorrect breadboard placement

### Tier 2 — Resistor sizing

Learners choose appropriate current-limiting resistors using:

- supply voltage
- LED forward voltage
- rated LED current
- practical E12 resistor values

Challenges cover over-current and under-driven LEDs.

### Tier 3 — Digital input logic

Learners work with:

- HIGH and LOW states
- push buttons
- pull-down resistors
- pull-up resistors
- floating inputs
- stuck inputs
- inverted logic

## Quick start

No build step is required.

```bash
python3 -m http.server 8000
