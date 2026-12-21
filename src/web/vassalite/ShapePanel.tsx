import {PaletteStrip} from './PaletteStrip';
import { hoverTile,leaveTile } from './ShapeMotion';
import { Notes } from './WorkspaceTools';
import { useEffect, useState } from 'react';
import type { CadApplication } from '../../contracts/application';
import type { CadPartDocument } from '../../contracts/document';
import type { CadRenderModel } from '../../contracts/render';
import { createCadUiActions } from '../CadUiAction';
import { allTiles, catalog, type Tile } from './catalog';
import { studio } from './ShapeStudio';
import { Thumbnail } from './Thumbnail';
import { ToolIcon } from './ToolIcon';

export interface ShapeProps {
  doc: CadPartDocument;
  app: CadApplication;
  model: CadRenderModel | null;
  busy: boolean;
  run(operation: () => Promise<void>): Promise<void>;
  clearSelection(): void;
  setNotice(message: string): void;
}

interface Props extends ShapeProps {
  tool: ReturnType<typeof import('./useShapeTool').useShapeTool>;
  selected?: string;
  choose(tile: Tile, x?: number, y?: number): void;
}

export function ShapePanel(props: Props) {
  const [images, setImages] = useState<Map<string,string>>();
  useEffect(()=>{
    let live = true;
    void studio().then(data=>{if(live)setImages(data);});
    return ()=>{live=false;leaveTile();};
  },[]);
  const { tool } = props;
  const [favorites, setFavorites] = useState<string[]>(()=>{
    try {
      const values = JSON.parse(localStorage.getItem('asa-3d-favorites')??'[]');
      if (Array.isArray(values)) return [...new Set(values.filter(value=>typeof value==='string')
        .map(name=>name==='Восьмигранник'?'Шестигранник':name))];
    } catch { /* Browser settings are optional. */ }
    return [];
  });
  const [searching,showSearch]=useState(false);
  const [query, search] = useState('');
  const [group, filter] = useState('all');
  useEffect(()=>{
    if(!tool.free&&group==='extra')filter('all');
  },[tool.free,group]);
  const items = (tool.free ? allTiles : catalog).filter(t => (searching || (group==='all'?(!tool.free||!t.extra):group==='extra'?t.extra:group==='favorites'?favorites.includes(t.name):(group==='cut')===t.value.cut)) &&
    (tool.free&&t.value.kind==='hexagon'?t.name+' многоугольник восьмигранник восьмиугольник треугольник':t.name)
      .toLowerCase().includes(query.trim().toLowerCase()));
  const id = tool.free ? 'feature.objects' : 'feature.primitive';
  const availability = props.app.getCommandAvailability(id);
  return <aside aria-label="Фигуры">
    <div className="a3-library-tools">
      <button aria-label="Рабочая плоскость" title={tool.free?'Выбрать рабочую плоскость на грани':'Показать сетку'} disabled={props.busy||!!tool.draft} aria-pressed={tool.free?tool.surface.selecting:tool.grid}
        onClick={()=>{tool.direct.cancel();tool.objects.multiple(false);tool.ruler.stop();tool.objects.tab('move');if(!tool.free){tool.toggle(!tool.grid);return;}
          tool.toggle(true);tool.objects.open(false);tool.surface.pick(!tool.surface.selecting);}}>
        <ToolIcon name="plane"/></button>
      <button disabled={props.busy || !!tool.draft} aria-label="Линейка на плоскости" title="Линейка на плоскости"
        aria-pressed={tool.ruler.active} onClick={()=>{tool.direct.cancel();tool.objects.multiple(false);tool.surface.pick(false);tool.objects.tab('move');tool.objects.open(false);tool.inspect(false);tool.ruler.toggle();}}><ToolIcon name="ruler"/></button>
      {tool.free?<Notes o={tool.objects}/>:<button aria-label="Избранное" title="Избранное" aria-pressed={group==='favorites'}
        onClick={()=>{search('');showSearch(false);filter(group==='favorites'?'all':'favorites');}}><ToolIcon name="star"/></button>}
    </div>
    <div className="a3-filter">
      {!searching?<select aria-label="Категория фигур" value={group} onChange={e=>filter(e.target.value)}>
        <option value="all">Основные формы</option>
        {tool.free&&<option value="extra">Дополнительные формы</option>}
        <option value="favorites">Избранное</option>
        <option value="solid">Тела</option><option value="cut">Отверстия</option>
      </select>:<input autoFocus type="search" aria-label="Поиск фигур" placeholder="Поиск фигур" value={query}
        onKeyDown={e=>{if(e.key==='Escape'){search('');showSearch(false);}}} onChange={e=>search(e.target.value)}/>}
      <button aria-label={searching?'Закрыть поиск':'Поиск фигур'} onClick={()=>{search('');showSearch(!searching);}}>
        <ToolIcon name={searching?'close':'search'}/></button>
    </div>
    <PaletteStrip filter={JSON.stringify([group,query,searching,tool.free,items.length])}>
      {!items.length && <span>{!searching&&group==='favorites'?'Отметьте фигуру звёздочкой в каталоге':'Фигуры не найдены'}</span>}
      {items.map(tile => {
        const [action] = createCadUiActions([
          { id, labelRu: tile.name, milestone: 'U2', status: 'implemented', backendCommand: id },
        ], { [id]: { enabled: (!props.busy||tool.direct.waiting.length>0) && !(tool.free&&tool.draft) && availability.enabled, execute: () => props.choose(tile) } });
        const starred = favorites.includes(tile.name);
        return <div key={tile.name} className="a3-card">
        <button className="a3-tile" disabled={!action.enabled} data-command-id={id}
          aria-pressed={props.selected === tile.name} aria-label={tile.name} title={tile.name} onClick={()=>{if(!tool.skipClick())void action.execute();}}
          onPointerEnter={e=>{if(e.pointerType==='mouse'&&!e.buttons)hoverTile(e.currentTarget,tile);}}
          onPointerLeave={leaveTile} draggable={false} onPointerDown={e=>tool.beginDrag(e,tile)}
          onPointerMove={tool.dragTile} onPointerUp={tool.endDrag} onPointerCancel={tool.cancelDrag} onLostPointerCapture={tool.cancelDrag}>
          {images?.has(tile.name) ? <img alt="" draggable={false} src={images.get(tile.name)}/> : <Thumbnail tile={tile}/>}
          <span>{tile.value.cut?({box:'Куб',cylinder:'Цилиндр',sphere:'Шар'} as Record<string,string>)[tile.value.kind]??tile.name:tile.name}</span>
        </button>
        <button className="a3-fav" aria-label={'В избранное · '+tile.name} aria-pressed={starred} onClick={()=>{
          const next=starred?favorites.filter(n=>n!==tile.name):[...favorites,tile.name];
          setFavorites(next);
          try { localStorage.setItem('asa-3d-favorites',JSON.stringify(next)); } catch { /* Current session. */ }
        }}><ToolIcon name="star"/></button>
        </div>;
      })}
    </PaletteStrip>
  </aside>;
}
