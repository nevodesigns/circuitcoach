# Adding Challenges

Challenges are defined in `js/challenges.js`.

A new challenge should normally be added as data rather than by introducing new solver-specific rules.

## Steps

1. Choose the tier.
2. Define the challenge ID.
3. Define the initial board state.
4. Define electrical parameters.
5. Define the target behavior.
6. Add deterministic engine tests.
7. Add UI tests when interaction changes.
8. Update the documentation.

A challenge should teach a specific concept and produce measurable evidence of the learner circuit state.
