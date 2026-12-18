export type FusionRectangleCommit = () => boolean | void | Promise<boolean | void>;

let activeCommit: FusionRectangleCommit | null = null;

/** Registers the mounted Fusion Rectangle panel commit owner (one active panel). */
export function registerFusionRectangleCommit(commit: FusionRectangleCommit): () => void {
  activeCommit = commit;
  return () => {
    if (activeCommit === commit) activeCommit = null;
  };
}

/** Returns null when no Fusion Rectangle panel owns the command (e.g. KOMPAS). */
export function commitRegisteredFusionRectangle(): boolean | void | Promise<boolean | void> | null {
  return activeCommit ? activeCommit() : null;
}
