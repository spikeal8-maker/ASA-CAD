import React from 'react';

export type ContextGlyphName='ok'|'cancel'|'orbit'|'orbit-center'|'orbit-reset'|'configuration'|'selection-set'|'fixed'|'delete-coincident'|'blank';

export function ContextGlyph({name}:{name:ContextGlyphName}){
 return <svg className="sketch-context-icon" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
  {name==='ok'&&<path d="m2 9 4 4L16 3" fill="none" stroke="#6e9b59" strokeWidth="3" strokeLinejoin="round"/>}
  {name==='cancel'&&<path d="m3 3 12 12M15 3 3 15" fill="none" stroke="#e86464" strokeWidth="2.5"/>}
  {name==='orbit'&&<><ellipse cx="9" cy="9" rx="7" ry="3" fill="none" stroke="#7a8c91"/><path d="M9 2v14" stroke="#4d8da8"/><path d="m7 3 2-2 2 2" fill="none" stroke="#7a8c91"/></>}
  {name==='orbit-center'&&<><circle cx="9" cy="9" r="6" fill="#e5ece6" stroke="#9faa9e"/><circle cx="9" cy="9" r="3" fill="#82bf91"/></>}
  {name==='orbit-reset'&&<><circle cx="5" cy="12" r="4" fill="#88c79a"/><path d="M7 7h9M7 7l4-4M7 7l4 4" fill="none" stroke="#8d9694" strokeWidth="1.5"/></>}
  {name==='configuration'&&<><path d="M3 5h7v9H3ZM9 2h6v9H9Z" fill="#f4f6f7" stroke="#a4afb2"/><path d="m1 1 15 15" stroke="#d48f8f"/></>}
  {name==='selection-set'&&<><path d="M2 6h11v10H2Z" fill="#accb9f" stroke="#6f9673"/><path d="M5 3h10v10H5Z" fill="#f5f5e4" stroke="#7f9a79"/><path d="M13 1v5m-2-2h5" stroke="#d39a45" strokeWidth="1.5"/></>}
  {name==='fixed'&&<><rect x="4" y="7" width="10" height="9" rx=".5" fill="#f9d1d1" stroke="#df5c5c"/><path d="M6 7V4a3 3 0 0 1 6 0v3M9 10v3" fill="none" stroke="#df5c5c" strokeWidth="1.2"/></>}
  {name==='delete-coincident'&&<><path d="M2 2v14h14" fill="none" stroke="#888" strokeDasharray="2 2"/><path d="m5 3 9 10m0-10L5 13" fill="none" stroke="#d31818" strokeWidth="2"/></>}
 </svg>;
}
