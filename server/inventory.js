import { scan } from './files.js';

// A local, read-only overview for people and tools. No credentials or personal records.
const { courses, files } = scan();
const inventory = courses.map(({ id, name, manifest }) => ({
  id,
  name,
  manifest,
  files: Object.values(files)
    .filter((file) => file.course === id)
    .map(({ sourceId, name, kind, path }) => ({ id: sourceId, name, kind, path })),
}));
console.log(JSON.stringify({ courses: inventory }, null, 2));
