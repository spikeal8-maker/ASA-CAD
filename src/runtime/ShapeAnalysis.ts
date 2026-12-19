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

export function shapeVolume(oc:any,shape: any): number {
  const properties = new oc.GProp_GProps_1();
  oc.BRepGProp.VolumeProperties_1(shape, properties, true, false, false);
  const result = properties.Mass();
  properties.delete?.();
  return result;
}
