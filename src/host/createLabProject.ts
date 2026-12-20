/** Match ASA Lab Project Core. Only an explicit UI confirmation creates a personal project. */
export async function createLabProject(idempotencyKey: string, request = globalThis.fetch, selection?:{kind:'part'|'assembly'|'drawing';editor:'kompas'|'fusion'|'vassalite'}): Promise<string> {
  const response = await request('/api/projects', {
    method:'POST', credentials:'same-origin', redirect:'error',
    headers:{'Content-Type':'application/json', Accept:'application/json', 'idempotency-key':idempotencyKey},
    body:JSON.stringify({scope:'personal', classroomId:null, module:'cad', automaticTitle:true,
      ...(selection ? {cadKind:selection.kind,cadEditor:selection.editor} : {})}),
  });
  if (!response.ok) throw Error('ASA Lab не создала проект. Проверьте доступ к личным проектам CAD.');
  const {project} = await response.json();
  if (project?.moduleKey !== 'cad' || project.scope !== 'personal' ||
      typeof project.id !== 'string' || !/^[\w-]+$/.test(project.id))
    throw Error('ASA Lab не подтвердила создание личного проекта CAD.');
  return project.id;
}
