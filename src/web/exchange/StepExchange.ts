import type {StepExchange} from '../../contracts/importedBody';
import {getFusionMeasureHost} from '../fusion/FusionMeasureState';

export function stepExchange():StepExchange|undefined{
  const target=getFusionMeasureHost()?.adapter as Partial<StepExchange>|undefined;
  if(target?.inspectStep&&target.exportStep)return target as StepExchange;
}
