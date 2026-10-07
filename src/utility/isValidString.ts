export const isValidString = (value: unknown): boolean => {
  let result = false;

  if (typeof value == 'string') {
    const normalizedValue = value.trim().replace(/\s/g, '');
    if (normalizedValue !== '') {
      result = true;
    }
  }

  return result;
};
