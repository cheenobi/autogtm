import {createHash} from "node:crypto"
import {readFileSync,mkdtempSync,rmSync,existsSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {execFileSync} from "node:child_process"
const digest = "84614963fe800de000524a97b4a42fe2797619e8cd14a387afb731913d8b3600"
const path = join(import.meta.dirname,"vibestack-websites.tar.gz")
const data = readFileSync(path)
if(createHash("sha256").update(data).digest("hex")!==digest)throw Error("Expected the verified bebfcd2 bundle")
const dir = mkdtempSync(join(tmpdir(),"vibestack-websites-"))
process.on("exit",()=>rmSync(dir,{recursive:true,force:true}))
execFileSync("tar",["-xzf","-","-C",dir],{input:data})
const {startTwins} = await import(pathToFileURL(join(dir,"src/server.ts")).href)
const port=Number(process.env.PORT??47861)
if(!Number.isInteger(port)||port<0||port>65535)throw Error("Invalid port")
const server=await startTwins({port})
const url=new URL(server.origin)
if(url.hostname!=="127.0.0.1")throw Error("Expected loopback")
const body=await (await fetch(url,{redirect:"error"})).text()
const links=new Set([...body.matchAll(/href="\/sites\/([\w-]+)\//g)].map(m=>m[1]))
if(links.size!==17)throw Error("Unexpected simulator catalog")
process.stdout.write("Vibestack websites · "+links.size+" interactive sites · "+url.href+"\n")
if(process.argv.includes("--verify"))await server.close()
else for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>void server.close())
