export const isJson = (string: string): boolean => {

  try {
    JSON.parse(string);
  } catch (error) {
    return false;
  }

  return true;

};
