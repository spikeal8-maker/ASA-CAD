import {once} from 'node:events'
import {spawn} from 'node:child_process'

// Keep the browser suite runnable without an existing server. A supplied
// ASA_CAD_SHELL_URL is the same explicit test fixture used by the M3 suite.
let server
try {
  if(!process.env.ASA_CAD_SHELL_URL){
    process.env.PORT='0'
    ;({server}=await import('../m2/static-server.mjs'))
    if(!server.listening)await once(server,'listening')
    process.env.ASA_CAD_SHELL_URL='http://127.0.0.1:'+server.address().port+'/'
  }
  for(const name of ['shapes','kompas','projections','images']){
    const child=spawn(process.execPath,['tests/m3/sketch-'+name+'-browser.mjs'],{stdio:'inherit'})
    const [exit]=await once(child,'exit')
    if(exit!==0)throw Error('Sketch browser check failed: '+name)
  }
}finally{
  server?.close()
}
