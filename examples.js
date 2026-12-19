import { cleanStory } from './story.js'

const focus = (...ids) => ids.map((target) => ({ target, op: 'highlight' }))
const draw = (...ids) => ids.map((target) => ({ target, op: 'draw' }))
const write = (target, label) => ({ target, op: 'relabel', label })
const line = (from, to, color = 0, label = '') => ({
  id: from + '_' + to,
  type: 'line',
  from,
  to,
  color,
  label,
})
const shape = (id, type, label, x, y, color = 0) => ({ id, type, label, x, y, color })

export function bstExample() {
  const code = [
    'Node* search(Node* p, int key) {',
    '  while (p && p->key != key) {',
    '    if (key < p->key)',
    '      p = p->left;',
    '    else',
    '      p = p->right;',
    '  }',
    '  return p;',
    '}',
  ].join('\n')
  const objects = [
    ...[
      [8, 50, 5],
      [3, 26, 25],
      [10, 74, 25],
      [1, 12, 44],
      [6, 40, 44],
      [14, 88, 44],
    ].map(([value, x, y]) => shape('n' + value, 'node', String(value), x, y)),
    ...[
      [8, 3],
      [8, 10],
      [3, 1],
      [3, 6],
      [10, 14],
    ].map(([a, b]) => line('n' + a, 'n' + b)),
    shape('test', 'equation', 'Find 6', 50, 57, 1),
  ]
  const steps = [
    { phrase: 'Start at', line: 2, actions: focus('n8') },
    { phrase: 'Six is smaller', line: 3, actions: [write('test', '6 < 8'), ...focus('n8')] },
    { phrase: 'Follow the left', line: 4, actions: focus('n8_n3', 'n3') },
    { phrase: 'Compare again', line: 2, actions: [write('test', '6 ≠ 3'), ...focus('n3')] },
    { phrase: 'Six is larger', line: 3, actions: [write('test', '6 > 3'), ...focus('n3')] },
    { phrase: 'Take the right', line: 5, endLine: 6, actions: focus('n3_n6', 'n6') },
    { phrase: 'The keys match', line: 2, actions: [write('test', '6 = 6'), ...focus('n6')] },
    { phrase: 'Return the node', line: 8, actions: [write('test', 'Found 6'), ...focus('n6')] },
  ]
  return {
    title: 'Binary search tree · Find 6',
    type: 'code',
    duration: 22,
    code,
    narration:
      'Start at the root, eight. Six is smaller than eight. Follow the left branch to three. Compare again at this node. Six is larger than three. Take the right branch to six. The keys match, so the loop stops. Return the node holding six.',
    animation: cleanStory({ objects, steps }),
  }
}

export function mathExample() {
  const objects = [
    shape('A', 'point', 'A', 18, 41, 1),
    shape('B', 'point', 'B', 62, 41, 1),
    shape('C', 'point', 'C', 62, 8, 1),
    line('A', 'B', 1, '4'),
    line('B', 'C', 1, '3'),
    line('A', 'C', 2, 'c'),
    shape('eq', 'equation', 'a² + b² = c²', 50, 56, 5),
  ]
  for (const o of objects) if (o.id !== 'A') o.hidden = true
  return {
    title: 'The Pythagorean theorem',
    type: 'diagram',
    duration: 16,
    narration:
      'Draw a base of four units. Go up three units at a right angle. Connect the endpoints to form the hypotenuse. Apply the Pythagorean theorem. Substitute the side lengths. The squares add to twenty five. The hypotenuse is five units long.',
    animation: cleanStory({
      objects,
      steps: [
        { phrase: 'Draw a base', actions: draw('B', 'A_B') },
        { phrase: 'Go up', actions: draw('C', 'B_C') },
        { phrase: 'Connect the endpoints', actions: draw('A_C') },
        { phrase: 'Apply the Pythagorean', actions: draw('eq') },
        { phrase: 'Substitute', actions: [write('eq', '4² + 3² = c²')] },
        { phrase: 'The squares', actions: [write('eq', '16 + 9 = 25 = c²')] },
        {
          phrase: 'The hypotenuse is',
          actions: [write('eq', 'c = √25 = 5'), write('A_C', '5'), ...focus('A_C')],
        },
      ],
    }),
  }
}
