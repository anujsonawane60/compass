'use strict';

// Schema v1 — baseline. No transformations needed.
// This migration exists only to mark the starting point.
// All installs using compass init will start at schema v1.
//
// How to add the next migration:
//   1. Create 002-your-description.js with the same shape
//   2. Bump CURRENT_SCHEMA in migrations/index.js to 2
//   3. Implement up() to transform state files from v1 → v2
//
// Example for adding a column to tasks.md:
//
//   up: async (stateDir) => {
//     const file = path.join(stateDir, 'tasks.md');
//     const content = fs.readFileSync(file, 'utf8');
//     const updated = addColumn(content, 'Tags', '');
//     fs.writeFileSync(file, updated, 'utf8');
//   }

module.exports = {
  version: 1,
  description: 'Initial schema baseline',
  up: async () => {},
};
