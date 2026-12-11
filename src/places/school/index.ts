// Place `school`: a short lesson of reading and math questions in Arianna's classroom
// (docs/places/school.md).
import type { PlaceDef } from '../registry';
import { SchoolScene } from './scene';

const school: PlaceDef = {
  id: 'school',
  title: 'School',
  create: (ctx) => new SchoolScene(ctx),
};

export default school;
