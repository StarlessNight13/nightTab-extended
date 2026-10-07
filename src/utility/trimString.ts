export function trimString(value: string): string;
export function trimString<T>(value: T): T;
export function trimString(value: unknown): unknown {

  if (typeof value == 'string') {
    return value.trim().replace(/\s\s+/g, ' ');
  } else {
    return value;
  }

}
