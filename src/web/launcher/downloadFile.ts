export function download(name:string,data:string,type:string) {
  const blob=new Blob([data],{type}), link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=name.replace(/[\\/:*?"<>|]/g,'_');
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
