import React,{useState} from 'react';
import {ConstructionForm} from './ConstructionForm';
import {constructionTools} from '../../contracts/construction';
import {smoothValues} from '../../contracts/construction/parametric';
import {SurfaceOperation} from './SurfaceOperation';
import {SurfaceSew} from './SurfaceSew';
import {editTools} from '../../contracts/construction/surfaceHistory';
import type {CadApplication} from '../../contracts/application';
import type {CadPartDocument} from '../../contracts/document';
import type {PartSketchWorkspace} from '../PartCadUiActionCatalogTypes';
import type {Preview} from './ConstructionView';
import './panel.css';
export type ConstructionProps={app:CadApplication;part:CadPartDocument;workspace:PartSketchWorkspace;tool:string;show(p:Preview):void;close():void};
export function ConstructionPanel(props:ConstructionProps){
  const [edit,choose]=useState(false);
  const shell=props.tool==='stitch'||props.tool==='unstitch';
  const items=(shell||editTools.includes(props.tool))?props.part.constructions?.filter(s=>
    !s.hidden&&smoothValues(s.tool,s.values)&&(props.tool==='stitch'||!!s.shellMate===(props.tool==='unstitch'))):undefined;
  if(shell&&edit&&items&&items.length>=2)return <SurfaceSew {...props} title={constructionTools[props.tool].title}
    items={items} back={()=>choose(false)}/>;
  if(shell)return <ConstructionForm {...props} modify={items&&items.length>=2?()=>choose(true):undefined}/>;
  if(edit&&items?.length)return <SurfaceOperation {...props} title={constructionTools[props.tool].title}
    items={items} back={()=>choose(false)}/>;
  return <ConstructionForm {...props} modify={items?.length?()=>choose(true):undefined}/>;
}
