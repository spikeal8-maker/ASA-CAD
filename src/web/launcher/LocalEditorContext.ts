import { createContext } from 'react';
import type { LocalCadProject } from '../../host/LocalCadProjects';

export const LocalEditorContext = createContext<{
  choose(mode: 'new' | 'open', reopen: () => void): void;
  projects(): LocalCadProject[];
} | null>(null);
