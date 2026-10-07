import type { ApplicationState, BookmarkGroup, PersistedSnapshot } from '../../types/domain';

export interface SnapshotParts {
  version: number;
  state: ApplicationState;
  bookmark: BookmarkGroup[];
}

export const createPersistedSnapshot = ({ version, state, bookmark }: SnapshotParts): PersistedSnapshot => ({
  nightTab: true,
  version,
  state,
  bookmark
});

// Runtime validation belongs to the later storage-validation phase.
export const parsePersistedSnapshot = (serialized: string): PersistedSnapshot =>
  JSON.parse(serialized) as PersistedSnapshot;
