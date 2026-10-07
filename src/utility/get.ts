import { makePath } from './makePath';
import type { PathSegment } from './makePath';

interface GetOptions {
  object?: object | null;
  path?: string | null;
}

type MutableObject = Record<PathSegment, unknown>;

export const get = ({
  object = null,
  path = null
}: GetOptions = {}): unknown => {
  const address = makePath(path);

  const getValue = (): unknown => {
    if (address === false) {
      return false;
    }

    let current: unknown = object;

    while (address.length > 1) {
      const currentKey = address.shift();

      if (currentKey === undefined) {
        return '';
      }

      const currentObject = current as MutableObject;
      if (!(currentKey in currentObject)) {
        currentObject[currentKey] = typeof currentKey === 'number' ? [] : {};
      }

      current = currentObject[currentKey];
    }

    const finalKey = address.shift();
    if (finalKey === undefined) {
      return '';
    }

    const finalObject = current as MutableObject;
    if (!(finalKey in finalObject)) {
      return '';
    }

    return finalObject[finalKey];
  };

  if (object !== null && path !== null && address !== false) {
    return getValue();
  }

  return false;
};
