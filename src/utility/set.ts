import { makePath } from './makePath';
import type { PathSegment } from './makePath';

interface SetOptions {
  object?: object | null;
  path?: string | null;
  value?: unknown;
}

type MutableObject = Record<PathSegment, unknown>;

export const set = ({
  object = null,
  path = null,
  value = null
}: SetOptions = {}): false | void => {
  const address = makePath(path);

  const setValue = (): void => {
    if (address === false) {
      return;
    }

    let current: unknown = object;

    while (address.length > 1) {
      const currentKey = address.shift();

      if (currentKey === undefined) {
        return;
      }

      const currentObject = current as MutableObject;
      if (!(currentKey in currentObject)) {
        currentObject[currentKey] = typeof currentKey === 'number' ? [] : {};
      }

      current = currentObject[currentKey];
    }

    const finalKey = address.shift();
    if (finalKey !== undefined) {
      (current as MutableObject)[finalKey] = value;
    }
  };

  if (object !== null && path !== null && value !== null && address !== false) {
    setValue();
  } else {
    return false;
  }
};
