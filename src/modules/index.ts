import type { LifeModule } from '../core/modules';
import { deepwork } from './deepwork';
import { diet } from './diet';
import { discipline } from './discipline';
import { gym } from './gym';
import { money } from './money';
import { mood } from './mood';
import { reading } from './reading';
import { sleep } from './sleep';
import { stats } from './stats';
import { steps } from './steps';

/** To add a module: make a folder next to discipline and plug it in with `built` here. */
export const MODULES: LifeModule[] = [
  { id: 'discipline', name: 'Discipline', group: 'self', x: 402, y: 213, about: 'Daily habits and things to quit', built: discipline },
  { id: 'gym', name: 'Gym', group: 'body', x: 257, y: 489, about: 'Workouts, muscle recovery and strength rank', built: gym },
  { id: 'diet', name: 'Diet', group: 'body', x: 262, y: 688, parent: 'sleep', about: 'Meals and your own daily targets', built: diet },
  { id: 'sleep', name: 'Sleep', group: 'body', x: 398, y: 605, about: 'Hours, quality and steady bedtimes', built: sleep },
  { id: 'stats', name: 'Body stats', group: 'body', x: 78, y: 451, parent: 'gym', about: 'Body weight over time', built: stats },
  { id: 'steps', name: 'Steps', group: 'body', x: 100, y: 592, parent: 'stats', about: 'Steps from your iPhone and a daily goal', built: steps },
  { id: 'reading', name: 'Reading', group: 'mind', x: 598, y: 213, about: 'Books, pages, minutes and audiobooks', built: reading },
  { id: 'learning', name: 'Learning', group: 'mind', x: 741, y: 327, about: 'Courses and skills' },
  { id: 'mood', name: 'Mood', group: 'self', x: 259, y: 327, about: 'Mood, energy and stress', built: mood },
  { id: 'meditation', name: 'Meditation', group: 'self', x: 256, y: 136, parent: 'mood', about: 'Meditation minutes and a journal' },
  { id: 'deepwork', name: 'Deep work', group: 'work', x: 743, y: 489, about: 'Focus timer and distractions', built: deepwork },
  { id: 'career', name: 'Career', group: 'work', x: 602, y: 605, about: 'Projects, milestones and wins' },
  { id: 'money', name: 'Money', group: 'work', x: 806, y: 643, parent: 'career', about: 'Money in, money out and invested', built: money },
  { id: 'relationships', name: 'Relationships', group: 'self', x: 118, y: 263, parent: 'mood', about: 'Catching up with people who matter' },
  { id: 'hobbies', name: 'Hobbies', group: 'mind', x: 826, y: 195, parent: 'learning', about: 'Anything you want to do more of' },
];
