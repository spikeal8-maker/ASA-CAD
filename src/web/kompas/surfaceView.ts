import type {SurfaceReport} from '../../contracts/measurement';
import type {SurfaceId} from './inspectionLabels';
import {surfaceLabels} from './inspectionLabels';

const fragmentShader=`
varying vec3 N,worldN;
varying vec2 coord;
varying float k,reachable;
uniform float style,amount,kMax;
uniform vec3 direction;
vec3 ramp(float t){
  return mix(mix(vec3(.05,.4,.78),vec3(.11,.77,.55),min(2.*t,1.)),vec3(.98,.26,.1),max(0.,2.*t-1.));
}
void main(){
  vec3 n=normalize(N),m=normalize(worldN);
  vec3 r=reflect(vec3(0.,0.,-1.),n);
  float lighting=.55+.45*max(dot(n,normalize(vec3(.3,.55,1.))),0.);
  vec3 col=vec3(.7,.82,.92);
  if(style==1.){
    col=ramp(clamp(k*amount/max(kMax,1.e-8),0.,1.));
  }else if(style==2.){
    float angle=degrees(asin(clamp(dot(m,direction),-1.,1.)));
    col=abs(angle)<=amount?vec3(.97,.74,.1):angle>0.?vec3(.14,.74,.47):vec3(.95,.23,.17);
  }else if(style==3.){
    float y=r.y*cos(amount)+r.x*sin(amount);
    col=mix(vec3(.25,.34,.48),vec3(.96,.99,1.),smoothstep(-.4,.74,y));
    col+=.36*exp(-90.*pow(abs(y-.42),2.))-.16*exp(-270.*y*y);
    lighting=1.;
  }else if(style==4.){
    vec2 g=coord*amount;
    vec2 d=abs(fract(g+.5)-.5)/max(fwidth(g),vec2(.0001));
    col=mix(vec3(.07,.26,.48),col,smoothstep(.35,1.1,min(d.x,d.y)));
  }else if(style==5.){
    float band=sin((r.y*.94+r.x*.34)*amount*3.14159);
    float aa=max(fwidth(band)*.4,.005);
    col=mix(vec3(.05,.09,.13),vec3(.98),smoothstep(-aa,aa,band));lighting=1.;
  }else if(style==6.){
    col=reachable>.5?vec3(.1,.77,.47):vec3(.95,.23,.17);
  }else if(style==7.){
    col=k>0.&&k*amount>=.99999?vec3(1.,.22,.12):vec3(.15,.55,.88);
  }
  gl_FragColor=vec4(col*lighting,1.);
}`;

// Directional accessibility for a zero-radius tool. Rasterize the model from
// the approach axis into a CPU depth map, then probe each triangle centroid.
export function access(report:SurfaceReport,axis:number){
  const {indices,positions:p}=report;
  const z=axis%3,x=(z+1)%3,y=(z+2)%3,sign=axis<3?1:-1;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,depth=0;
  for(let i=0;i<p.length;i+=3){
    left=Math.min(left,p[i+x]);right=Math.max(right,p[i+x]);
    top=Math.min(top,p[i+y]);bottom=Math.max(bottom,p[i+y]);
    depth=Math.max(depth,Math.abs(p[i+z]));
  }
  const size=512;
  const map=new Float64Array(size*size).fill(-Infinity);
  const screen=(i:number)=>[(p[i+x]-left)*(size-1)/(right-left),(p[i+y]-top)*(size-1)/(bottom-top),p[i+z]*sign];
  const projected=new Float32Array(p.length);
  for(let i=0;i<p.length;i+=3)projected.set(screen(i),i);
  const values=new Float32Array(indices.length);
  for(let pass=0;pass<2;pass++)for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
    const ax=projected[a],ay=projected[a+1],az=projected[a+2];
    const bx=projected[b],by=projected[b+1],bz=projected[b+2];
    const cx=projected[c],cy=projected[c+1],cz=projected[c+2];
    const B=bx-ax,C=cx-ax,D=by-ay,E=cy-ay,T=B*E-C*D;
    if(T*sign<1e-8)continue;
    if(pass){
      const ix=Math.round((ax+bx+cx)/3),iy=Math.round((ay+by+cy)/3);
      const tol=1e-6*(depth+1)+.52*(Math.abs(E*(bz-az)-D*(cz-az))+Math.abs(B*(cz-az)-C*(bz-az)))/Math.abs(T);
      const visible=(az+bz+cz)/3>=map[iy*size+ix]-tol;
      if(visible)values.fill(1,i,i+3);
      continue;
    }
    for(let j=Math.ceil(Math.min(ay,by,cy));j<=Math.max(ay,by,cy);j++){
      const end=Math.max(ax,bx,cx);
      for(let h=Math.ceil(Math.min(ax,bx,cx));h<=end;h++){
        const u=((h-ax)*E-(j-ay)*C)/T,v=((j-ay)*B-(h-ax)*D)/T;
        if(u>=0&&v>=0&&u+v<=1)map[j*size+h]=Math.max(map[j*size+h],az+u*(bz-az)+v*(cz-az));
      }
    }
  }
  return values;
}

export function surfaceView(three:typeof import('three'),canvas:HTMLCanvasElement,r:SurfaceReport,id:SurfaceId,kMax:number){
  const renderer=new three.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});
  renderer.setClearColor(0xf6f8fa);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
  const g=new three.BufferGeometry();
  const attr=(name:string,values:Float32Array,n:number)=>g.setAttribute(name,new three.BufferAttribute(values,n));
  attr('position',r.positions,3);attr('normal',r.normals,3);attr('uv',r.uv,2);attr('kappa',r.curvature,1);
  attr('visibleFrom',new Float32Array(r.curvature.length),1);
  g.setIndex(new three.BufferAttribute(r.indices,1));
  g.computeBoundingSphere();
  const {center,radius}=g.boundingSphere!;
  const geometry=id==='part.analysis.access'?g.toNonIndexed():g;
  const uniforms={style:{value:Object.keys(surfaceLabels).indexOf(id)},amount:{value:1},kMax:{value:kMax},
    direction:{value:new three.Vector3(0,0,1)}};
  const material=new three.ShaderMaterial({uniforms,fragmentShader,vertexShader:`
    attribute float kappa,visibleFrom;
    varying float k,reachable;
    varying vec3 N,worldN;
    varying vec2 coord;
    void main(){
      N=normalMatrix*normal;worldN=normal;k=kappa;coord=uv;reachable=visibleFrom;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`});
  const body=new three.Mesh(geometry,material);
  body.position.copy(center).multiplyScalar(-1);
  const scene=new three.Scene(),camera=new three.OrthographicCamera(-1,1,1,-1,.01,8);
  scene.add(body);
  const lines=new three.BufferGeometry(),mat=new three.LineBasicMaterial({color:0xc42430});
  const comb=new three.LineSegments(lines,mat);
  if(id==='part.analysis.comb'){comb.position.copy(body.position);scene.add(comb);}
  let yaw=.65,pitch=.55,zoom=1,axis=-1;
  function paint(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w<1||h<1)return;
    const px=renderer.getPixelRatio();
    if(Math.floor(w*px)!==canvas.width||Math.floor(h*px)!==canvas.height)renderer.setSize(w,h,false);
    camera.left=-radius*1.3*Math.max(1,w/h)/zoom;camera.right=-camera.left;
    camera.top=radius*1.3*Math.max(1,h/w)/zoom;camera.bottom=-camera.top;
    camera.far=radius*12;camera.near=radius*.001;
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)).multiplyScalar(radius*5);
    camera.up.set(0,0,1);camera.lookAt(0,0,0);camera.updateProjectionMatrix();renderer.render(scene,camera);
  }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId))return;
    yaw-=e.movementX*.012;pitch=Math.min(1.56,Math.max(-1.56,pitch+e.movementY*.012));paint();
  };
  canvas.onwheel=e=>{e.preventDefault();zoom=Math.max(.4,Math.min(6,zoom*Math.exp(-e.deltaY*.001)));paint();};
  const resize=new ResizeObserver(paint);resize.observe(canvas);
  return {update(amount:number,next:number){
    uniforms.amount.value=amount;
    uniforms.direction.value.set(0,0,0).setComponent(next%3,next<3?1:-1);
    if(id==='part.analysis.access'&&axis!==next){
      const attr=geometry.getAttribute('visibleFrom');
      attr.array.set(access(r,next));attr.needsUpdate=true;
    }
    axis=next;
    if(id==='part.analysis.comb'){
      const points:number[]=[];
      const stride=Math.ceil(r.curvature.length/1500);
      for(let i=0;i<r.curvature.length;i+=stride){
        const scale=r.curvature[i]*radius*amount/Math.max(1e-10,kMax);
        for(let q=0;q<2;q++)for(let j=3*i;j<3*i+3;j++)points.push(r.positions[j]+q*r.normals[j]*scale);
      }
      lines.dispose();lines.setAttribute('position',new three.Float32BufferAttribute(points,3));lines.computeBoundingSphere();
    }
    paint();
  },dispose(){
    resize.disconnect();canvas.onpointerdown=canvas.onpointermove=canvas.onwheel=null;
    geometry.dispose();if(geometry!==g)g.dispose();material.dispose();lines.dispose();mat.dispose();
    renderer.dispose();
  }};
}
