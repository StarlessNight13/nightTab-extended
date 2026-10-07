import type { BookmarkGroup } from '../../types/domain';

export const groupDefault: BookmarkGroup = {
  name: { text: '', show: true },
  collapse: false,
  toolbar: {
    size: 100,
    openAll: { show: true },
    collapse: { show: true }
  },
  items: []
};
