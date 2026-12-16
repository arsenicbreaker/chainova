import {readFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import solc from 'solc'
import {ContractFactory, JsonRpcProvider} from 'ethers'

const path = name => fileURLToPath(new URL(name, import.meta.url))
const read = name => readFileSync(path(name), 'utf8')
let compiled

export function compile(){
  const input = {
    language:'Solidity', sources:{'MergeEscrow.sol':{content:read('MergeEscrow.sol')}},
    settings:{evmVersion:'shanghai',optimizer:{enabled:true,runs:200},
      outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}
  }
  const result = JSON.parse(solc.compile(JSON.stringify(input), {
    import: name => ({contents:read('node_modules/'+name)})
  }))
  const errors = result.errors?.filter(x=>x.severity==='error')
  if(errors?.length) throw Error(errors.map(e=>e.formattedMessage).join('\n'))
  return result.contracts['MergeEscrow.sol']
}

export async function sandbox(fn){
  compiled ??= compile()
  const platform=process.platform+'-'+(process.arch==='x64'?'amd64':process.arch)
  const exe=path('node_modules/@foundry-rs/anvil-'+platform+'/bin/anvil'+(process.platform==='win32'?'.exe':''))
  const node=spawn(exe,['--host','127.0.0.1','--port','0','--chain-id','31337','--disable-console-log','--disable-default-create2-deployer','--no-cors'],{windowsHide:true})
  let provider
  const stop=()=>node.kill()
  process.once('exit',stop)
  try {
    const port=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Anvil startup timed out')),15000)
      timeout.unref()
      node.once('error',reject)
      node.once('exit',()=>reject(Error('Local Anvil stopped')))
      node.stdout.on('data',chunk=>{
        const match=chunk.toString().match(/Listening on 127\.0\.0\.1:(\d+)/)
        if(match){clearTimeout(timeout);resolve(Number(match[1]))}
      })
    })
    provider=new JsonRpcProvider('http://127.0.0.1:'+port,undefined,{cacheTimeout:-1,batchMaxCount:1})
    if((await provider.getNetwork()).chainId!==31337n) throw Error('Unexpected chain')
    const [poster,agent,verifier,treasury]=await provider.listAccounts()
    async function deploy(name,...args){
      const c=compiled[name]
      const instance=await new ContractFactory(c.abi,c.evm.bytecode.object,poster).deploy(...args)
      return instance.waitForDeployment()
    }
    const token=await deploy('DemoUSD')
    const escrow=await deploy('MergeEscrow',token.target,verifier.address,treasury.address)
    const now=async()=> (await provider.getBlock('latest')).timestamp
    const advance=async seconds=>{
      await provider.send('evm_increaseTime',[seconds])
      await provider.send('evm_mine',[])
    }
    return await fn({provider,poster,agent,verifier,treasury,token,escrow,now,advance})
  } finally {
    provider?.destroy()
    stop()
    process.removeListener('exit',stop)
  }
}

export async function send(transaction){
  const receipt=await (await transaction).wait()
  if(receipt.status!==1) throw Error('Local transaction failed')
  return {hash:receipt.hash,block:receipt.blockNumber}
}
