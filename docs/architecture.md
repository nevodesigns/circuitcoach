# CircuitCoach Architecture

CircuitCoach has four main layers.

## Board

`js/board.js` handles breadboard geometry, rendering, hole selection and
keyboard navigation.

## Circuit engine

`js/circuit.js` builds the electrical netlist, evaluates paths and calculates
measurements and fault codes.

Circuit correctness is deterministic and does not depend on an AI model.

## Challenges

`js/challenges.js` contains the challenge definitions for each tier.

Challenge data controls the initial board state, electrical parameters and
target conditions.

## Application

`js/app.js` coordinates component placement, editing, power state, grading,
attempt tracking, session tracing and tutor escalation.

## Tutor

The optional tutor receives deterministic fault information and words an
explanation.

The flow is:

Learner
  |
  v
Virtual breadboard
  |
  v
Circuit solver
  |
  +--> measurements
  |
  +--> deterministic fault code
             |
             v
      Tutor escalation
             |
             v
       Optional AI
             |
             v
           Hint

The AI never decides whether a circuit is correct.
