// 數位分冊的「動手練習」：登記量測、韌體實作、感測保護三章的題目。畫面與判分在 ../shared/practice.js。
import { exercises as measureExercises } from './exercises.js';
import { embeddedExercises } from '../embedded/exercises.js';
import { protectExercises } from '../protect/exercises.js';
import { practice, bindPractice, registerExercises } from '../shared/practice.js';

registerExercises({ ...measureExercises, ...embeddedExercises, ...protectExercises });
export { practice, bindPractice, registerExercises };
