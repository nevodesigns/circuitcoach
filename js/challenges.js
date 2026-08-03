/* challenges.js — Tier 1 challenge variants.
   Three variants so the adaptive engine (Tier 2/3 work) has somewhere to
   go: repeat, drop to the guided rebuild, or push the constrained build. */
(function (global) {
  'use strict';
  var CC = (global.CC = global.CC || {});

  function led(a, b) { return { type: 'led', a: a, b: b }; }
  function res(a, b, ohms) { return { type: 'resistor', a: a, b: b, ohms: ohms || 220 }; }
  function wire(a, b) { return { type: 'wire', a: a, b: b }; }

  var TIER1 = [
    {
      id: 'T1-A',
      tier: 1,
      name: 'Light it up',
      supply: 5.0,
      brief: 'Build a complete loop from SRC+, through a current-limiting resistor and the LED, ' +
        'and back to SRC−. Current enters an LED at the anode — the long leg.',
      bin: { led: 1, resistor: 1, wire: 8 },
      resistorOhms: 220,
      preplaced: [],
      rules: { requireResistor: true },
      objectives: ['LED seated', 'Resistor seated', 'SRC+ tied to the board', 'SRC− tied to the board']
    },
    {
      id: 'T1-B',
      tier: 1,
      name: 'Backwards on the bench',
      supply: 5.0,
      brief: 'This board is already wired and every joint is sound, but it stays dark. ' +
        'Find the fault and change as little as you can. Click a seated LED to flip it.',
      bin: { led: 1, resistor: 1, wire: 8 },
      resistorOhms: 220,
      preplaced: [
        wire('SRC+', 'TP2'),
        wire('SRC-', 'TN2'),
        wire('TP7', 'E7'),
        res('A7', 'A11', 220),
        led('A15', 'A11'),
        wire('E15', 'TN15')
      ],
      rules: { requireResistor: true },
      objectives: ['LED seated', 'Resistor seated', 'SRC+ tied to the board', 'SRC− tied to the board']
    },
    {
      id: 'T1-C',
      tier: 1,
      name: 'Across the channel',
      supply: 5.0,
      brief: 'SRC+ already feeds column 8. Finish the loop — but seat the LED across the centre ' +
        'channel, one leg in each half, the way a real part is mounted so its legs cannot short.',
      bin: { led: 1, resistor: 1, wire: 6 },
      resistorOhms: 220,
      preplaced: [
        wire('SRC+', 'TP3'),
        wire('SRC-', 'TN3'),
        wire('TP8', 'E8')
      ],
      rules: { requireResistor: true, ledStraddlesRavine: true },
      objectives: ['LED seated', 'Resistor seated', 'LED straddles the centre channel', 'SRC− tied to the board']
    }
  ];

  CC.challenges = { TIER1: TIER1 };
})(window);
