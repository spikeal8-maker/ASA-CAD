import React from 'react';
import artwork from './artwork.v6.json';
import promotedArtwork from './promoted-artwork.v6.json';
import {sketchIcons} from './SketchIcons';
import {nativeCommandIcons} from './nativeArtwork';
import {own} from './LiveIconOwn';
// Own vector reconstruction of the observed bevelled block and concentric hole.
const hole='<path d="M6 16 17 6h27v29L33 45H6Z" fill="#b9babc" stroke="#8d9295" stroke-width="1.45" stroke-linejoin="round"/><path d="M6 16 17 6h27L33 16Z" fill="#f2f3f3" stroke="#969b9e" stroke-width="1.2" stroke-linejoin="round"/><path d="M33 16 44 6v29L33 45Z" fill="#b9bbbd" stroke="#8c9296" stroke-width="1.2"/><path d="M6 16h27v29H6Z" fill="#d9dcde" stroke="#92979a" stroke-width="1.25"/><ellipse cx="20" cy="30" rx="10.1" ry="11.1" fill="#a2a7aa" stroke="#969c9f" stroke-width=".75"/><ellipse cx="20" cy="30" rx="8.2" ry="9.1" fill="#f5f7f8" stroke="#d4dde1" stroke-width="1"/><path d="M18 21.2c-3.4.8-6.1 4.4-6.1 8.8 0 5 3.7 9.1 8.1 9.1 3.9 0 7.2-3 8-7.3-4.8-.7-9.1-4.1-10-10.6Z" fill="#66b4e4"/><path d="M16.7 22.5c-2.6 1.6-4 4.1-4 7.5 0 4.3 3.3 8 7.2 8" fill="none" stroke="#90c9eb" stroke-width=".9"/>';
export function LiveIcon({id,size=36}:{id:string;size?:number}){
 // Sketch ribbon items carry a "sketch.native.<CommandId>" icon key; the
 // native registry is keyed by the bare Fusion command id.
 const bare=id.startsWith('sketch.native.')?id.slice('sketch.native.'.length):id;
 const native=bare==='part.sketch.create'?'SketchCreate':bare==='part.extrude'?'Extrude':bare==='part.fillet'?'FusionFilletEdgesCommand':bare==='part.chamfer'?'FusionChamferCommand':bare==='part.measureEdge'?'MeasureEdgeLengthCommand':bare==='part.measureArea'?'MeasureFaceAreaCommand':bare;
 // Native Fusion 360 artwork extracted from the installed application wins
 // over redrawn placeholders; provenance: scripts/native-icons-manifest.json.
 const nativeUrl=nativeCommandIcons[bare]||nativeCommandIcons[id]||nativeCommandIcons[native];
 if(nativeUrl)return <span className="live-icon" style={{width:size,height:size}} data-art-status="native-extracted" aria-hidden="true"><img src={nativeUrl} width={size} height={size} alt="" draggable={false}/></span>;
 const body=id==='FusionHoleCommand'?hole:own[native]||own[id]||sketchIcons[id];
 if(body)return <svg width={size} height={size} viewBox="0 0 50 50" aria-hidden="true" className="live-icon" dangerouslySetInnerHTML={{__html:body}}/>;
 const art=(promotedArtwork as Record<string,{svg:string;status:string}>)[native]
  ||(artwork as Record<string,{svg:string;status:string}>)[native];
 if(art)return <span className="live-icon" style={{width:size,height:size}} data-art-status={art.status} aria-hidden="true" dangerouslySetInnerHTML={{__html:art.svg}}/>;
 return <svg className="live-icon" width={size} height={size} viewBox="0 0 50 50" aria-hidden="true"><path d="M9 10h32v30H9Z" fill="#e8f3f8" stroke="#8eabb9" strokeWidth="1.5"/><path d="M16 18h18M16 25h18M16 32h11" stroke="#639ab7" strokeWidth="2"/></svg>;
}
