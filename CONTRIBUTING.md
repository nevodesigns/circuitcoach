# Contributing to CircuitCoach

CircuitCoach is an open-source embedded systems learning simulator.

The circuit simulator is deterministic. Circuit correctness is decided by the
solver. The optional AI layer only words tutor hints.

## Development

1. Fork the repository.
2. Create a focused branch.
3. Make the smallest change that solves the problem.
4. Add or update tests when behavior changes.
5. Run the test suite.
6. Open a pull request with a clear explanation.

## Tests

Engine tests:

    node tests/engine.js

Browser tests:

    CHROME="$(command -v google-chrome || command -v chromium || command -v chromium-browser)"
    CHROME="$CHROME" node tests/ui.js

The live tutor test uses an external AI provider and may consume API quota.
Run it deliberately.

## Rules

- Keep circuit correctness deterministic.
- Do not put API keys or credentials in the repository.
- Keep provider-specific AI logic separate from grading.
- Update documentation when public behavior changes.
- Keep changes focused and testable.

## Pull requests

Explain:

- what changed;
- why it changed;
- how you tested it;
- any known limitations.
