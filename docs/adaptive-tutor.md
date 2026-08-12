# Adaptive Tutor

The AI tutor is optional.

Circuit correctness is always determined by the deterministic simulator. The AI provider only turns the resulting fault information into a learner-facing hint.

## Provider boundary

The tutor may receive fault code, tier, challenge, measurements, attempt information and previous hints.

Provider output is never used as the grading result.

## External dependency

The current implementation can use Google Gemini.

The simulator remains usable without an API key.
