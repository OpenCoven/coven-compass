// Sample values copied from the built-in simulation (dist/index.html). Nothing here is observed data.
export type Familiar = 'Astra' | 'Cody' | 'Echo' | 'Charm';

export const familiars: { name: Familiar; agents: number; tone: string }[] = [
  { name: 'Astra', agents: 24, tone: 'text-fam-astra' },
  { name: 'Cody', agents: 54, tone: 'text-fam-cody' },
  { name: 'Echo', agents: 23, tone: 'text-fam-echo' },
  { name: 'Charm', agents: 13, tone: 'text-fam-charm' },
];

export const projects = [
  { name: 'psyche-build', missions: 4, agents: 74, requests: 3, dormant: false },
  { name: 'coven-cave', missions: 2, agents: 28, requests: 0, dormant: false },
  { name: 'ui', missions: 1, agents: 12, requests: 0, dormant: false },
  { name: 'brand', missions: 0, agents: 0, requests: 0, dormant: true },
];

export const missions = [
  { name: 'Review readiness', lead: 'Astra' as Familiar, agents: 23, requests: 2, state: 'Needs you' },
  { name: 'Source survey', lead: 'Astra' as Familiar, agents: 16, requests: 1, state: 'Needs you' },
  { name: 'Config refactor', lead: 'Cody' as Familiar, agents: 14, requests: 0, state: 'Active' },
  { name: 'Release note', lead: 'Echo' as Familiar, agents: 21, requests: 0, state: 'Active' },
];

export const messages = [
  { from: 'You', time: '04:32', text: 'Get the build ready for review. Survey the sources, fix what conflicts, and draft the reviewer note. Nothing sends without me.' },
  { from: 'Psyche', time: '04:33', text: 'Opening Review readiness with Astra, Cody and Echo on its council. I will open more missions as the work splits, and bring you anything that needs a decision.' },
  { from: 'Astra', context: 'Source survey', time: '04:53', text: 'Survey done. 14 sources read, 3 in conflict. Passing the conflicts to Cody.' },
  { from: 'Cody', context: 'Review readiness', time: '05:00', text: 'Unit and device tests are running across 10 agents.' },
  { from: 'Echo', context: 'Review readiness', time: '05:07', text: 'Note drafted for reviewers. Holding until you say send.' },
  { from: 'Charm', context: 'Config refactor', time: '05:09', text: 'Six captures from the refactor, filed to the shelf.' },
];
