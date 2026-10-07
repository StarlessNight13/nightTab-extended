export type PathSegment = string | number;

export const makePath = (path: string | null | undefined): PathSegment[] | false => {
  if (!path) {
    return false;
  }

  if (path.includes('[') && path.includes(']')) {
    const segments: PathSegment[] = path
      .split('.')
      .join(',')
      .split('[')
      .join(',')
      .split(']')
      .join(',')
      .split(',');

    for (let index = 0; index < segments.length; index++) {
      if (segments[index] === '') {
        segments.splice(index, 1);
      }

      const segment = segments[index];
      if (typeof segment === 'string') {
        const number = parseInt(segment, 10);
        if (!Number.isNaN(number)) {
          segments[index] = number;
        }
      }
    }

    return segments;
  }

  return path.split('.');
};
