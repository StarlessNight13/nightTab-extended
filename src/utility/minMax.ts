export interface MinMaxOptions {
  min?: number;
  max?: number;
  value?: number;
}

export const minMax = ({
  min = 0,
  max = 0,
  value = 0
}: MinMaxOptions = {}): number => {

  if (value > max) {

    return max;

  } else if (value < min) {

    return min;

  } else if (Number.isNaN(value)) {

    return min;

  } else {

    return value;

  }

};
