import React from 'react';

export type LiveNavIconId = 'home' | 'lookAt' | 'hand' | 'orbit' | 'select' | 'zoomIn' | 'zoomOut' | 'fit' | 'display' | 'grid';

/**
 * Fusion-style navigation glyphs drawn as line icons (no vendor bitmaps):
 * home cube, look-at screen, hand, orbit, cursor, magnifiers, fit frame,
 * monitor and grid. 16 px viewBox, stroke = currentColor.
 */
export function LiveNavIcon({ id }: { id: LiveNavIconId }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (id) {
    case 'home':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <path d="M8 1.8 14 5v6L8 14.2 2 11V5z" />
        <path d="M2 5l6 3 6-3M8 8v6" />
        <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
      </svg>;
    case 'lookAt':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <rect x="1.6" y="3" width="12.8" height="9" rx=".8" />
        <rect x="2.6" y="4" width="10.8" height="4.4" fill="currentColor" stroke="none" opacity=".55" />
        <path d="M8 12v2.4M5.4 14.4h5.2" />
      </svg>;
    case 'hand':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <path d="M5 8.4V4.6a1 1 0 0 1 2 0V7M7 7V3.4a1 1 0 0 1 2 0V7M9 7V4a1 1 0 0 1 2 0v4.2" />
        <path d="M11 8.2a1 1 0 0 1 2 .2v2.2A4.2 4.2 0 0 1 8.8 14H8a4 4 0 0 1-4-4V8.6a1 1 0 0 1 2 0" />
      </svg>;
    case 'orbit':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <path d="M13 8a5 5 0 1 1-1.7-3.8" />
        <path d="M13 2.6v2.6h-2.6" />
        <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
      </svg>;
    case 'select':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <path d="M3.4 2.4 12 8.4l-3.6.6 1.9 3.6-1.7.9L6.8 9.9 4 12z" fill="currentColor" stroke="none" />
      </svg>;
    case 'zoomIn':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <circle cx="7" cy="7" r="4.2" />
        <path d="M10.2 10.2 14 14M5.4 7h3.2M7 5.4v3.2" />
      </svg>;
    case 'zoomOut':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <circle cx="7" cy="7" r="4.2" />
        <path d="M10.2 10.2 14 14M5.4 7h3.2" />
      </svg>;
    case 'fit':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <path d="M1.6 5.4V2.4h3M14.4 5.4v-3h-3M1.6 10.6v3h3M14.4 10.6v3h-3" strokeDasharray="2.4 1.4" />
        <circle cx="8" cy="8" r="2.6" />
        <path d="M9.8 9.8 12 12" />
      </svg>;
    case 'display':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <rect x="1.8" y="2.6" width="12.4" height="8.6" rx=".8" />
        <path d="M8 11.2v2M5.2 13.8h5.6M8 6.8v4M6.2 8.6h3.6" />
      </svg>;
    case 'grid':
      return <svg viewBox="0 0 16 16" aria-hidden="true" {...common}>
        <rect x="1.8" y="1.8" width="12.4" height="12.4" rx=".6" />
        <path d="M5.9 1.8v12.4M10.1 1.8v12.4M1.8 5.9h12.4M1.8 10.1h12.4" />
      </svg>;
  }
}
