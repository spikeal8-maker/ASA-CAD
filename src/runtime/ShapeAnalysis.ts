/** Exact analytic bounds (arcs/cylinders), not just vertex positions. */
export function shapeBounds(oc:any,shape: any) {
  const box = new oc.Bnd_Box_1();
  oc.BRepBndLib.AddOptimal(shape, box, false, false);
  if(box.IsVoid()){
    box.delete();
    return {minX:0,minY:0,minZ:0,maxX:0,maxY:0,maxZ:0};
  }
  const min = box.CornerMin();
  const max = box.CornerMax();
  const result = { minX: min.X(), minY: min.Y(), minZ: min.Z(), maxX: max.X(), maxY: max.Y(), maxZ: max.Z() };
  min.delete?.();
  max.delete?.();
  box.delete?.();
  return result;
}

export function shapeVolume(oc:any,shape: any,adaptive=false): number {
  const properties = new oc.GProp_GProps_1();
  try{
    // Non-uniform transforms produce spline surfaces that require adaptive integration.
    if(adaptive)oc.BRepGProp.VolumeProperties_2(shape,properties,1e-8,true,false);
    else oc.BRepGProp.VolumeProperties_1(shape,properties,true,false,false);
    return properties.Mass();
  }finally{properties.delete();}
}
