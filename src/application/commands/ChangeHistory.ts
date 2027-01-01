import {validateCadDocument,type CadPartDocument} from '../../contracts/document';
import {historyBlocker,type HistoryChange} from '../../contracts/featureHistory';

/** Keep feature, body, sketch and reference IDs stable. Never publish a
 * partial change or accept arbitrary fields from an untyped caller. */
export function changeHistory(part:CadPartDocument,change:HistoryChange){
  const {featureId,op}=change;
  const reason=historyBlocker(part,featureId,op);
  if(reason)throw Error(reason);
  const features=part.features.slice();
  const index=features.findIndex(f=>f.id===featureId);
  const feature=features[index];
  if(change.op==='rename'){
    const name=typeof change.name==='string'?change.name.trim():'';
    if(!name||name.length>96||/[\u0000-\u001f\u007f]/.test(name))
      throw Error('Введите название операции до 96 символов в одну строку');
    if(name===feature.name)return {ok:true,changed:false};
    features[index]={...feature,name};
  }else if(op==='up'||op==='down'){
    const dest=index+(op==='up'?-1:1);
    features[index]=features[dest];
    features[dest]=feature;
  }else if(op==='suppress'||op==='restore'){
    features[index]={...feature,suppressed:op==='suppress'};
  }else throw Error('Неизвестное действие с историей');
  validateCadDocument({...part,features});
  part.features=features;
  return {ok:true,changed:true};
}
