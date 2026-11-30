import { readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative } from 'node:path';

export function outsideRepository(path) {
  const absolute = realpathSync(path);
  const fromRepo = relative(realpathSync('.'), absolute);
  if (!isAbsolute(fromRepo) && !/^\.\.[\\/]/.test(fromRepo) && fromRepo !== '..') throw new Error();
  return absolute;
}

export function readPrivateSource(path) {
  const source = outsideRepository(path);
  if (statSync(source).size > 8 * 1024 * 1024) throw new Error();
  const value = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
  if (Array.isArray(value) && value.length && value.every(text => typeof text === 'string' && text.trim())) {
    return { kind: 'list', values: new Set(value) };
  }
  if (value?.format !== 'chang-journey-import' || value.version !== 1 || !value.journey || !Array.isArray(value.days) ||
      !Array.isArray(value.activities) || !Array.isArray(value.places)) throw new Error();
  return { kind: 'journey', values: new Set(stringsIn(value)) };
}

function* stringsIn(root, candidates = false) {
  const stack = [root];
  const metadata = /^(?:id|.*(?:Ids?|Blob)|sha256|createdAt|updatedAt|format|timeZone|currency|status|category|settings|seedKey|coverEmoji)$/;
  while (stack.length) {
    const value = stack.pop();
    if (typeof value === 'string' && value.trim()) yield value;
    else if (Array.isArray(value)) {
      for (const item of value) stack.push(item);
    } else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (!candidates || !metadata.test(key)) stack.push(item);
      }
    }
  }
}

export function reviewCandidates(path) {
  const source = outsideRepository(path);
  if (readPrivateSource(source).kind !== 'journey') throw new Error();
  const value = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
  return [...new Set(stringsIn(value, true))];
}
