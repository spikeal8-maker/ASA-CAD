export const workshop:Record<string,[title:string,native:string]>={
  impact:['Оценка экологичности производства','GravityClimate_ManufacturingSustainabilityInsights_MainDialog'],
  assign:['Назначить правило для пластика','FusionAssignPlasticRuleCommand'],
  advice:['Рекомендации по конструкции','DesignAdviceCmd'],
  nest:['Подготовить раскрой','MSFNestAuthoringCmd'],
  automation:['Сценарии и надстройки','ScriptsManagerCommand'],
  graph:['Системное моделирование','FusionGraphExecutorAddinPaletteCmd'],
};
export const workshopIds=Object.fromEntries(Object.entries(workshop).map(([k,[,n]])=>[n,'part.workshop.'+k]));
