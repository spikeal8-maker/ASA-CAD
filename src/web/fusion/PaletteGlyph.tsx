import React from 'react';

export function PaletteGlyph({kind}: {kind: 'compute'|'construction'|'look-at'}) {
  return <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {kind === 'compute' && <>
      <path d="M4 3v18M3 5h5M3 11h5M3 19h17M8 4v6m0 4v5M13 6v12" fill="none" stroke="#858585" strokeWidth="1.7"/>
      <rect x="15" y="3" width="6" height="16" rx="1" fill="#ededed" stroke="#858585"/>
      <circle cx="18" cy="7" r="1.7" fill="#c67371"/><circle cx="18" cy="13" r="1.7" fill="#7ba57b"/>
    </>}
    {kind === 'construction' && <>
      <path d="M3 12h18M15 2v21" fill="none" stroke="#8c8c8c" strokeWidth="1.2" strokeDasharray="3 2"/>
      <path d="m3 10 14-7M5 15l14 6" fill="none" stroke="#d54d4d" strokeWidth="1.4"/>
      <path d="m5 12 12 5M6 9l10-5" fill="none" stroke="#686868" strokeWidth="1.1" strokeDasharray="2 2"/>
    </>}
    {kind === 'look-at' && <>
      <path d="M4 10h17v11H4Z" fill="#dadada" stroke="#888" strokeWidth="1.5"/>
      <path d="M6 12h13v7H6Z" fill="#92c7df" stroke="#7b9baa"/>
      <path d="M11 2v7H6m0 0 5-7" fill="none" stroke="#818181" strokeWidth="1.5" strokeLinejoin="round"/>
    </>}
  </svg>;
}
