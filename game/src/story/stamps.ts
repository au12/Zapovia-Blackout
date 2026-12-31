/** Stamps on the results form. All rights reserved: see LICENSE-ASSETS.md in the repository root. Nothing here ever rewards a measure. */
export interface Stamp { id: string; name: string; how: string; /** not shown before it is earned */ secret?: boolean }
export const STAMPS: readonly Stamp[] = [
  { id: 'proper', name: 'Actual repair', how: 'His own stud, with tape' },
  { id: 'announced', name: 'Men at work', how: 'The sign was up at the end' },
  { id: 'quiet', name: 'Nobody complained', how: 'Never louder than complaining' },
  { id: 'upright', name: 'Vertical', how: 'No falls' },
  { id: 'insulated', name: 'Not a wire', how: 'No shocks' },
  { id: 'fish', name: 'The fish survived', how: 'Aquarium dark under 60 seconds' },
  { id: 'dressed', name: 'Dressed for work', how: 'Something protective on his head' },
  { id: 'fork', name: 'Fork engineering', how: 'Flat 12 runs through cutlery' },
  { id: 'lent', name: 'Good neighbors', how: 'Flat 12 runs on a borrowed fuse' },
  { id: 'guest', name: 'Good guest', how: 'Drank the tea' },
  { id: 'post', name: 'Postman', how: 'Somebody got their mail' },
  { id: 'sausage', name: 'Organic conductor', how: 'A sausage in the cabinet', secret: true },
  { id: 'hats', name: 'Three hats', how: 'One man, three hats', secret: true },
  { id: 'duel', name: 'Last switch standing', how: 'Won the light switch war', secret: true },
  { id: 'song', name: 'Accordion, unlicensed', how: 'Played until somebody noticed', secret: true },
  { id: 'chute', name: 'Tidy landing', how: 'Fed the chute five times', secret: true },
  { id: 'cat', name: 'Refused by a cat', how: 'She has decided', secret: true },
  { id: 'polish', name: 'Shining example', how: 'Polished the floor for 20 seconds', secret: true },
  { id: 'trick', name: 'Long distance caller', how: 'Rang a bell from across the room', secret: true },
];
export type StampResult = Stamp & { got: boolean };
