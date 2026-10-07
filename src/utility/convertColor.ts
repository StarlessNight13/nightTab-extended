import type { HslColor, RgbColor } from '../types/domain';

export const convertColor = {
  rgb: {
    hsl: (rgb: RgbColor): HslColor => {
      const r = rgb.r / 255;
      const g = rgb.g / 255;
      const b = rgb.b / 255;
      const min = Math.min(r, g, b);
      const max = Math.max(r, g, b);
      const delta = max - min;
      let h: number;
      let s: number;

      if (max === min) {
        h = 0;
      } else if (r === max) {
        h = (g - b) / delta;
      } else if (g === max) {
        h = 2 + (b - r) / delta;
      } else {
        h = 4 + (r - g) / delta;
      }

      h = Math.min(h * 60, 360);

      if (h < 0) {
        h += 360;
      }

      const l = (min + max) / 2;

      if (max === min) {
        s = 0;
      } else if (l <= 0.5) {
        s = delta / (max + min);
      } else {
        s = delta / (2 - max - min);
      }

      return {
        h: Math.round(h),
        s: Math.round(s * 100),
        l: Math.round(l * 100)
      };
    },
    hex: (rgb: RgbColor): string => {
      const integer = ((Math.round(rgb.r) & 0xFF) << 16) +
        ((Math.round(rgb.g) & 0xFF) << 8) +
        (Math.round(rgb.b) & 0xFF);
      const hex = integer.toString(16);

      return '#' + '000000'.substring(hex.length) + hex;
    }
  },
  hsl: {
    rgb: (hsl: HslColor): RgbColor => {
      const h = hsl.h / 360;
      const s = hsl.s / 100;
      const l = hsl.l / 100;
      let t2: number;
      let t3: number;
      let value: number;

      if (s === 0) {
        value = l * 255;
        return {
          r: Math.round(value),
          g: Math.round(value),
          b: Math.round(value)
        };
      }

      if (l < 0.5) {
        t2 = l * (1 + s);
      } else {
        t2 = l + s - l * s;
      }

      const t1 = 2 * l - t2;
      const rgb: [number, number, number] = [0, 0, 0];

      for (let i = 0; i < 3; i++) {
        t3 = h + 1 / 3 * -(i - 1);

        if (t3 < 0) {
          t3++;
        }

        if (t3 > 1) {
          t3--;
        }

        if (6 * t3 < 1) {
          value = t1 + (t2 - t1) * 6 * t3;
        } else if (2 * t3 < 1) {
          value = t2;
        } else if (3 * t3 < 2) {
          value = t1 + (t2 - t1) * (2 / 3 - t3) * 6;
        } else {
          value = t1;
        }

        rgb[i] = value * 255;
      }

      return {
        r: Math.round(rgb[0]),
        g: Math.round(rgb[1]),
        b: Math.round(rgb[2])
      };
    }
  },
  hex: {
    rgb: (input: string | number): RgbColor => {
      const hex = typeof input === 'number' ? input.toString(16) : input;
      const match = hex.match(/[a-f0-9]{6}|[a-f0-9]{3}/i);
      const matchValue = match?.[0];

      if (!matchValue) {
        return { r: 0, g: 0, b: 0 };
      }

      const colorString = matchValue.length === 3
        ? matchValue.split('').map((character) => character + character).join('')
        : matchValue;
      const integer = parseInt(colorString, 16);

      return {
        r: (integer >> 16) & 0xFF,
        g: (integer >> 8) & 0xFF,
        b: integer & 0xFF
      };
    }
  }
};
