import type {CadPartDocument} from '../../contracts/document';
import {checkLibrary,normalizeMaterial,type PartMaterial} from '../../contracts/partMaterial';

export function changeMaterial(part:CadPartDocument,value:PartMaterial|null,library?:PartMaterial[]){
  const metadata={...part.metadata};
  if(library!==undefined){
    if(metadata.materialLibrary!==undefined){
      try{checkLibrary(JSON.parse(String(metadata.materialLibrary)));}
      catch{throw Error('Сохранённая библиотека материалов повреждена или несовместима. Она оставлена без изменений');}
    }
    const rows=checkLibrary(library);
    if(rows.length)metadata.materialLibrary=JSON.stringify(rows);
    else delete metadata.materialLibrary;
  }
  if(value===null){
    delete metadata.physicalMaterial;
    delete metadata.densityGcm3;
  }else{
    const {name,density}=normalizeMaterial(value);
    metadata.physicalMaterial=name;
    metadata.densityGcm3=density;
  }
  if(['physicalMaterial','densityGcm3','materialLibrary'].every(key=>metadata[key]===part.metadata?.[key]))return {ok:true,changed:false};
  part.metadata=metadata;
  return {ok:true,changed:true};
}
