/** Rank names and colours live only here, so they are easy to change. */
export const RANKS = [
  { name: 'Bronze', light: '#f3bb93', mid: '#b8683a', dark: '#6e3617' },
  { name: 'Silver', light: '#f4f7fa', mid: '#a9b5c2', dark: '#5c6875' },
  { name: 'Gold', light: '#ffedb0', mid: '#e9b23a', dark: '#8a5a0c' },
  { name: 'Platinum', light: '#e2fbf6', mid: '#7fcfc4', dark: '#2f7d78' },
  { name: 'Diamond', light: '#e3f1ff', mid: '#74b4ff', dark: '#2a5cb8' },
  { name: 'Titan', light: '#ffd9d2', mid: '#ff6a55', dark: '#9b1f2b' },
];
const STEPS = ['III', 'II', 'I'];
/** The first step up takes this much XP, the second twice as much, the third three times, and so on. */
export const FIRST_STEP_XP = 250;

export function rankFor(xp: number) {
  const last = RANKS.length * STEPS.length - 1;
  const name = (s: number) => `${RANKS[Math.floor(s / STEPS.length)].name} ${STEPS[s % STEPS.length]}`;
  let step = 0;
  let left = xp;
  while (step < last && left >= (step + 1) * FIRST_STEP_XP) left -= ++step * FIRST_STEP_XP;
  const cost = (step + 1) * FIRST_STEP_XP;
  const top = step === last;
  return {
    metal: RANKS[Math.floor(step / STEPS.length)],
    name: name(step),
    percent: top ? 100 : (left / cost) * 100,
    toNext: top ? 'Top rank reached' : `${cost - left} XP to ${name(step + 1)}`,
  };
}

/** Level 2 takes 100 XP, and each level after that takes 100 more than the one before. */
export function levelFor(xp: number) {
  let level = 1;
  let left = xp;
  while (left >= level * 100) left -= level++ * 100;
  return { level, percent: (left / (level * 100)) * 100, toNext: level * 100 - left };
}
