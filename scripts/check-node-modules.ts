// pnpm runs this before it installs. An install through a linked node_modules rewrites the links of
// the checkout that owns it, and they break when this worktree is removed.
import { lstatSync } from 'node:fs';

if (lstatSync('node_modules', { throwIfNoEntry: false })?.isSymbolicLink()) {
  console.error(
    'node_modules is a link to another checkout. Delete the link and run pnpm install, which takes a few seconds.'
  );
  process.exit(1);
}
