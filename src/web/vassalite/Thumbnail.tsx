import { useId } from 'react';
import { polygon, type Primitive } from '../../contracts/primitive';
import type { Tile } from './catalog';
import { ink } from './ShapeEdges';

function extruded(value: Primitive, id: string) {
  const h = value.height <= 10 ? 10 : 24;
  const points = polygon({ ...value, width: 62, length: 59 }).map(([x,y]) =>
    [44 + x * .93 + y * .36, 40 - h / 2 + x * .32 - y * .66]);
  const path = (pairs: number[][]) => 'M' + pairs.map(pair => pair.map(n => +n.toFixed(1)).join(',')).join('L') + 'Z';
  const bottom = ([x,y]: number[]) => [x, y + h];
  const sides = points.map((a,i) => {
    const b = points[(i+1) % points.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const shade = .2 - .18 * dy / Math.hypot(dx, dy);
    return { d: path([a, b, bottom(b), bottom(a)]), shade, z: a[1] + b[1], dx };
  }).filter(s => s.dx > 0).sort((a,b) => a.z - b.z);
  return <>
    {sides.map(({d,shade},i) => <g key={i}><path d={d}/><path d={d} fill="black" opacity={shade}/></g>)}
    <path d={path(points)} fill={id}/>
  </>;
}

export function Thumbnail({ tile }: { tile: Tile }) {
  const id = 'shape' + useId().replace(/:/g, '');
  const fill = (s: string) => 'url(#' + id + s + ')';
  const { kind, cut } = tile.value;
  const color = cut ? '#abb4bf' : tile.color;
  const shadow = '#' + [1,3,5].map(i=>Math.round(parseInt(color.slice(i,i+2),16)*.64).toString(16).padStart(2,'0')).join('');
  const tube = kind === 'tube';
  function figure() {
    switch (kind) {
      case 'box': return <>
        <path d="M10 20 44 33V73L10 58Z" fill={color} />
        <path d="M44 33 78 20V58L44 73Z" fill={color}/>
        <path d="M44 33 78 20V58L44 73Z" fill="black" opacity=".27"/>
        <path d="M10 20 44 7 78 20 44 33Z" fill={fill('top')}/>
      </>;
      case 'cylinder':
      case 'tube': return <>
        <path d="M15 20V59a29 11 0 0 0 58 0V20Z" fill={fill('side')}/>
        <ellipse cx="44" cy="20" rx="29" ry="11" fill={fill('top')}/>
        {tube && <ellipse cx="44" cy="20" rx="20" ry="7" transform="rotate(180 44 20)" fill={fill('side')}/>}
      </>;
      case 'sphere': return <circle cx="44" cy="40" r="33" fill={fill('ball')}/>;
      case 'dome': return <path d="M9 52a35 35 0 0 1 70 0A35 14 0 0 1 9 52" fill={fill('ball')}/>;
      case 'cone': return <path d="M44 7 12 58a32 12 0 0 0 64 0Z" fill={fill('side')}/>;
      case 'torus': return <>
        <ellipse cx="44" cy="42" rx="29" ry="17" fill="none" stroke={fill('side')} strokeWidth="17"/>
        <ellipse cx="44" cy="37" rx="29" ry="17" fill="none" stroke={fill('top')} strokeWidth="10"/>
      </>;
      default: return extruded(tile.value, fill('top'));
    }
  }
  return <svg viewBox="0 0 88 82" aria-hidden="true">
    <defs>
      <linearGradient id={id+'top'} x2=".85" y2="1"><stop stopColor="white"/>
        <stop offset=".04" stopColor={color} stopOpacity=".63"/><stop offset="1" stopColor={color}/></linearGradient>
      <linearGradient id={id+'side'}><stop stopColor={color}/><stop offset=".27" stopColor={color} stopOpacity=".84"/>
        <stop offset=".5" stopColor={color}/><stop offset="1" stopColor={shadow}/></linearGradient>
      <radialGradient id={id+'ball'} cx=".33" cy=".24" r=".81">
        <stop stopColor="white"/><stop offset=".28" stopColor={color} stopOpacity=".81"/>
        <stop offset=".65" stopColor={color}/><stop offset="1" stopColor={shadow}/>
      </radialGradient>
      <pattern id={id+'cut'} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
        <path d="M1 0V8" stroke="white" strokeWidth="4" opacity=".75"/>
      </pattern>
    </defs>
    <ellipse cx="46" cy="69" rx="30" ry="5" fill="#2c475b" opacity=".12"/>
    <g fill={color} opacity={cut ? .75 : 1}>{figure()}</g>
    {cut && <path fill={fill('cut')} d={kind === 'box' ? 'M10 20 44 7 78 20V58L44 73 10 58Z'
      : 'M15 20a29 11 0 0 1 58 0V59a29 11 0 0 1-58 0Z'}/>}
    {kind==='box'&&<path d="M10 20 44 7 78 20V58L44 73 10 58ZM10 20 44 33 78 20M44 33V73"
      fill="none" stroke={ink} strokeWidth="1.2" strokeLinejoin="round"/>}
  </svg>;
}
