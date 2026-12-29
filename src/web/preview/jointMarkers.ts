import type { CadTransform } from '../../contracts/document';
import type { OrthographicCamera, Scene } from 'three';

/** Temporary, non-pickable joint axes. Keep all geometry out of the
 * occurrence mesh cache, the picking list and the saved project card. */
export function jointMarkers(T:typeof import('three'),scene:Scene,camera:OrthographicCamera){
  const sphere=new T.SphereGeometry(.075,12,8),shaft=new T.CylinderGeometry(.026,.026,.81,12);
  const tip=new T.ConeGeometry(.083,.24,16);
  const marks=[0x006caf,0xdc6200,0x842bad,0x158560].map((color,index)=>{
    const material=new T.MeshBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true});
    const group=new T.Group();
    const length=index ? .74 : 1;
    const origin=new T.Mesh(sphere,material);
    const line=new T.Mesh(shaft,material),head=new T.Mesh(tip,material);
    line.position.z=.405;head.position.z=.9;
    line.rotation.x=head.rotation.x=Math.PI/2;
    for(const child of [origin,line,head])child.renderOrder=10+index;
    group.add(origin,line,head);
    group.visible=false;
    scene.add(group);
    return {group,material,length};
  });
  return {
    update(poses:CadTransform[]=[]){
      for(const [i,{group}] of marks.entries()){
        group.visible=!!poses[i];
        if(poses[i]){
          group.position.fromArray(poses[i].translation);
          group.quaternion.fromArray(poses[i].rotationQuaternion);
        }
      }
    },
    scale(height:number){
      const size=(camera.top-camera.bottom)/camera.zoom*Math.min(.16,48/Math.max(1,height));
      for(const {group,length} of marks)group.scale.setScalar(size*length);
    },
    dispose(){
      for(const {material,group} of marks){scene.remove(group);material.dispose();}
      sphere.dispose();shaft.dispose();tip.dispose();
    },
  };
}
