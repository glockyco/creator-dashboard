import { InvalidResponseError } from '../http';

export type Vdf = { [key: string]: string | Vdf };

/** Parses Steam's text format of nested `"key" "value"` and `"key" { ... }` entries. */
export function parseVdf(text: string): Vdf {
  const root: Vdf = {};
  const parents: Vdf[] = [];
  let current = root;
  let key: string | null = null;

  for (const [token, quoted] of text.matchAll(/"((?:[^"\\]|\\.)*)"|[{}]/gs)) {
    if (token === '{') {
      if (key === null) throw new InvalidResponseError('Steam sent app info with a block that has no name');
      const block: Vdf = {};
      current[key] = block;
      parents.push(current);
      current = block;
      key = null;
    } else if (token === '}') {
      const parent = parents.pop();
      if (!parent || key !== null)
        throw new InvalidResponseError('Steam sent app info with an unexpected end of a block');
      current = parent;
    } else {
      const value = quoted.replace(/\\(.)/gs, '$1');
      if (key === null) key = value;
      else {
        current[key] = value;
        key = null;
      }
    }
  }
  if (parents.length > 0 || key !== null) throw new InvalidResponseError('Steam sent incomplete app info');
  return root;
}
