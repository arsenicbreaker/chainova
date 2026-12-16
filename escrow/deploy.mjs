import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {compile} from './chain.mjs'
import {ContractFactory,Contract,JsonRpcProvider,getAddress,toQuantity} from 'ethers'

const artifact=compile().BaseSepoliaEscrow
const files={
  '/':['text/html',readFileSync(new URL('deploy.html',import.meta.url))],
  '/wallet.js':['text/javascript',readFileSync(new URL('wallet.mjs',import.meta.url))],
  '/ethers.js':['text/javascript',readFileSync(new URL('node_modules/ethers/dist/ethers.min.js',import.meta.url))],
  '/artifact.json':['application/json',JSON.stringify({abi:artifact.abi,bytecode:'0x'+artifact.evm.bytecode.object})]
}
const rpc=new JsonRpcProvider('https://base-sepolia-rpc.publicnode.com',84532,{batchMaxCount:1})
const factory=new ContractFactory(artifact.abi,artifact.evm.bytecode.object)
createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:8745'||req.method!=='GET'){
    res.writeHead(404);res.end();return
  }
  if(/^\/estimate\/0x[0-9a-fA-F]{40}$/.test(req.url)){
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json')
    try{
      const from=getAddress(req.url.slice(10))
      const token=new Contract('0x036CbD53842c5426634e7929541eC2318f3dCF7e',['function decimals() view returns(uint8)'],rpc)
      if((await rpc.getNetwork()).chainId!==84532n||await token.decimals()!==6n) throw Error('Jaringan atau token tidak cocok.')
      const tx=await factory.getDeployTransaction(from,from)
      const gas=await rpc.estimateGas({...tx,from})
      res.end(JSON.stringify({gas:toQuantity(gas*120n/100n)}))
    }catch(e){
      res.statusCode=502
      res.end(JSON.stringify({error:(e.error?.message||e.shortMessage||e.message).slice(0,200)}))
    }
    return
  }
  if(!Object.hasOwn(files,req.url)){res.writeHead(404);res.end();return}
  const [type,data]=files[req.url]
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
    'Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
  res.end(data)
}).listen(8745,'127.0.0.1',()=>console.log('Base Sepolia deployment · http://127.0.0.1:8745/'))
