/** These commands deliberately open the provider, never relay project data. */
export const resources:Record<string,[title:string,url:string,components?:boolean]>={
  InsertMcMasterCarrComponentCommand:['McMaster-Carr','https://www.mcmaster.com/',true],
  cadenasparts4cad:['CADENAS · 3Dfindit','https://www.3dfindit.com/',true],
  traceparts_insert:['TraceParts','https://www.traceparts.com/en',true],
  ExchangeAppStoreCommand:['Каталог надстроек Autodesk','https://apps.autodesk.com/FUSION/en/Home/Index'],
  APIHelpCommand:['Программный интерфейс Fusion','https://help.autodesk.com/cloudhelp/ENU/Fusion-360-API/files/UserManualIndex_UM.htm'],
  SystemModelerAutomationDocsCmd:['Справка по системному моделированию','https://help.autodesk.com/view/fusion360/ENU/?guid=SYSM-USER-INTERFACE'],
};
export const resourceIds=Object.fromEntries(Object.keys(resources).map(k=>[k,'part.resources.'+k]));
