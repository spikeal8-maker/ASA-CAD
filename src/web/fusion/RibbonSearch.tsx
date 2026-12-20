import type {CadShellTopProps} from '../CadShellTop';
import {LiveIcon} from './LiveIcon';
import {requestSketchSelection} from './sketchView';
import {reason,run} from './liveActions';
import {itemAction,sketchSearchItems} from './sketchCommands';
import {searchRibbon} from './ribbonCommands';

interface Props {
  search:string;
  get:CadShellTopProps['getAction'];
  sketch:boolean;
  close:()=>void;
}

export function RibbonSearch({search,get,sketch,close}:Props){
  const needle=search.trim().toLowerCase().replaceAll('ё','е');
  if(!needle)return null;
  const results=sketch?sketchSearchItems
    .filter(item=>item.label.toLowerCase().replaceAll('ё','е').includes(needle)&&(!item.children||itemAction(item,get)))
    .map(item=>{
      if(item.nativeId==='SelectCommand')return {name:item.label,icon:item.icon,nativeId:item.nativeId,
        id:undefined,enabled:true,title:item.label,execute:requestSketchSelection};
      const action=itemAction(item,get);
      return {name:item.label,icon:item.icon,id:action?.id??item.actionId,nativeId:item.nativeId,
        enabled:!!action?.enabled,title:item.label+(action?.enabled?'':' — '+reason(action)),
        execute:()=>{if(action?.enabled)run(action.id);}};
    }).sort((a,b)=>Number(b.enabled)-Number(a.enabled)).slice(0,15):searchRibbon(search,get);
  return <div className="live-menu live-search-results" role="menu" aria-label="Результаты поиска">
    {results.map((cmd,index)=><button key={index} type="button" role="menuitem"
      data-command-id={cmd.id} data-native-menu-command={'nativeId' in cmd?cmd.nativeId:undefined}
      disabled={!cmd.enabled} title={cmd.title} onClick={()=>{close();cmd.execute();}}>
      {cmd.icon&&<LiveIcon id={cmd.icon} size={20}/>}<span>{cmd.name}</span>
    </button>)}
    {!results.length&&<p>Команды не найдены</p>}
  </div>;
}
