/** Original 24-unit drawings. Only closed silhouettes get a wash.
 * Open arrowheads, sockets and ticks never inherit the toolbar fill. */
const blue='#b8dcfa',pale='#e5f2ff';
const bulb=<>
  <path fill={blue} d="M8.5 16.5c0-3-3-3.6-3-8a6.5 6.5 0 0 1 13 0c0 4.4-3 5-3 8Z"/>
  <path d="M9 19h6m-5 2.5h4"/>
  <path stroke="white" strokeWidth="1.8" d="M8.6 8.5a3.6 3.6 0 0 1 3-3.6"/>
</>;
const tray=<path d="M3 13v8h18v-8h-4l-1.5 3H8.5L7 13Z" fill={blue}/>;
const cube=<path d="m4 7 8-4 8 4v9l-8 5-8-5Zm0 0 8 4 8-4m-8 4v10" fill={blue}/>;
export const drawings={
  reveal:bulb,
  invert:<><rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 3"/>
    <path d="M4 20 20 4v16Z" fill={blue}/></>,
  palette:<><circle cx="8" cy="9" r="5.5" fill="#f6a9a0"/><circle cx="16" cy="9" r="5.5" fill="#ffde7e"/>
    <circle cx="12" cy="16" r="5.5" fill={blue}/></>,
  hideBody:<>
    <path d="M8.5 16.5c0-3-3-3.6-3-8a7 7 0 0 1 .3-2M9.5 2.5A6.5 6.5 0 0 1 18.5 8.5c0 2-.6 3.4-1.5 4.5M9 19h6m-5 2.5h4M3 2l18 18"/>
  </>,
  lock:<><path d="M7.5 10V7a4.5 4.5 0 0 1 9 0v3"/><rect x="4" y="10" width="16" height="11.5" rx="1" fill={blue}/><path d="M12 14v3"/></>,
  unlock:<><path d="M11 10V6.5a4.5 4.5 0 0 1 9 0"/><rect x="3" y="10" width="16" height="11.5" rx="1" fill={blue}/><path d="M11 14v3"/></>,
  copy:<><path d="M5 16H2V3h13v3"/><rect x="7" y="8" width="14" height="13" rx=".9" fill={blue}/></>,
  paste:<><path d="M6 19H3V4h5m7 0h3v2"/><rect x="8" y="2" width="7" height="4" rx="1" fill={pale}/><path d="M8 9h13v13H8z" fill={blue}/></>,
  duplicate:<><path d="m7 13-5 1.5L4 22l10-2.5-.4-2" fill={pale}/><path d="M10 9 5 10l1.4 8 11-1.7-.4-3" fill={blue}/><rect x="9" y="2" width="13" height="11" rx="1" fill={pale}/></>,
  trash:<><path d="M5 6h14l-1 15H6Z" fill={blue}/><path d="M3 6h18M9 5V2.5h6V5M10 10v7m4-7v7"/></>,
  undo:<path fill={blue} d="M2 12 11 6v4c6.3 0 9.6 2.1 11 7-3.5-2.6-7-3.1-11-3v4Z"/>,
  redo:<path fill={blue} d="M22 12 13 6v4C6.7 10 3.4 12.1 2 17c3.5-2.6 7-3.1 11-3v4Z"/>,
  group:<><path strokeDasharray="3 3" d="M2 2h20v20H2z"/><path fill={pale} d="M6 6h9v9H6Z"/><circle cx="14.5" cy="14.5" r="4.7" fill={blue}/></>,
  union:<path fill={blue} d="M2.5 3h13v5.6A6.5 6.5 0 1 1 8.5 16h-6Z"/>,
  common:<><path d="M3 3h12v12H3Z"/><circle cx="15" cy="15" r="6.5"/><path fill={blue} d="M8.5 15A6.5 6.5 0 0 1 15 8.5V15Z"/></>,
  apart:<><path fill={blue} d="M2 3h8v8H2z"/><circle cx="16.5" cy="16.5" r="5" fill={pale}/><path d="m14 9 6-6m-5 0h5v5M9 14l-6 6m5 0H3v-5"/></>,
  align:<><path d="M3 2v20"/><path d="M6 4h10v6H6zM6 14h15v6H6z" fill={blue}/></>,
  mirror:<><path d="M12 2v20" strokeDasharray="2 2"/><path d="M9 4v16H1Z" fill={pale}/><path d="M15 4v16h8Z" fill={blue}/></>,
  magnet:<><path d="M4 14V9a7 7 0 0 1 14 0v5h-4V9a3 3 0 1 0-6 0v5Z" fill={blue} transform="rotate(-23 11 9)"/><path d="m5.1 14.5 3.5-1.5m5.7-2.4 3.5-1.5M2 19q3 5 10 1t10 0" strokeDasharray="1 2" strokeWidth="1.9"/></>,
  tape:<><path d="M2 18V10a7.5 7.5 0 0 1 15 0v8Z" fill={blue}/><circle cx="9.5" cy="10" r="3.7" fill={pale}/><path d="M17 12h5v10h-2v-4h-3Z" fill={pale}/></>,
  shapePlane:<g transform="rotate(-28 12 13)"><path d="M7 13V4h10v9" fill="white"/><path fill="#8cd6af" d="M2 12h20v8H2z"/><path d="M2 16h20M8.5 12v8m7-8v8" strokeWidth="1"/></g>,
  down:<>{tray}<path fill={blue} d="M8 8h2V2h4v6h2l-4 5Z"/><path strokeDasharray="2 3" d="M3 11V6h3m12 0h3v5"/></>,
  home:<path fill={blue} d="M1.5 12 12 2l10.5 10H19v9h-5v-7h-4v7H5v-9Z"/>,
  project:<>{cube}<path d="m1.5 14 10.5 7 10.5-7"/></>,
  fit:<><path d="M2 6V2h4m12 0h4v4m0 12v4h-4M6 22H2v-4"/><path d="m6 12 6-6 6 6-6 6Z" fill={blue}/></>,
  visibility:<path d="m7 10 5 5 5-5Z" fill="currentColor" stroke="none"/>,
  plane:<g strokeWidth=".95"><path fill="#f3fbff" d="M2 3.5 22 2v20L2 20.5Z"/>
    <path d="M5 3.3v17.4M8.2 3v18M11.5 2.8v18.4M15 2.5v19M18.5 2.3v19.4M2 6.4l20-1.1M2 9.2l20-.5M2 12h20M2 14.8l20 .5M2 17.6l20 1.1" strokeWidth=".48"/></g>,
  ruler:<g strokeWidth="1.1"><path fill="#f3fbff" d="M2 2h5v15h15v5H2Z"/><path d="M7 5H5m2 3H4m3 3H5m2 3H4m6 3v2m3-2v3m3-3v2m3-2v3" strokeWidth=".75"/></g>,
  note:<g strokeWidth="1.05"><path d="M5 2h14q2 0 2 2v12q0 2-2 2h-4l-4 4-2-4H5q-2 0-2-2V4q0-2 2-2Z" fill="#f3fbff"/><path d="M7 7h9m-9 3h10m-10 3h7"/></g>,
};
