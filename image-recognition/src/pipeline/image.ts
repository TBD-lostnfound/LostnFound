import sharp, {type Sharp} from "sharp";
import {Worker} from "node:worker_threads";
export const isHeic=(photo:Buffer)=>photo.length>12&&photo.toString("ascii",4,8)==="ftyp"&&["heic","heix","hevc","hevx","mif1","msf1"].includes(photo.toString("ascii",8,12));
let heicBusy=false;
async function decodeHeic(photo:Buffer):Promise<{width:number;height:number;data:Uint8Array}>{
 if(heicBusy)throw new Error("Another HEIC photo is being converted. Please try again shortly.");
 heicBusy=true;
 try{return await new Promise((resolve,reject)=>{
  const worker=new Worker(new URL("./heic-worker.mjs",import.meta.url),{execArgv:[],resourceLimits:{maxOldGenerationSizeMb:256}});
  let settled=false;
  const finish=(error:Error|null,result?:{width:number;height:number;data:Uint8Array})=>{if(settled)return;settled=true;clearTimeout(timer);void worker.terminate();error?reject(error):resolve(result!);};
  const timer=setTimeout(()=>finish(new Error("HEIC conversion timed out. Export the photo as JPEG and try again.")),20000);
  worker.once("message",r=>r.error?finish(new Error(r.error)):finish(null,r));
  worker.once("error",()=>finish(new Error("HEIC conversion failed. Export the photo as JPEG and try again.")));
  worker.once("exit",()=>{if(!settled)finish(new Error("HEIC conversion stopped. Please try a JPEG photo."));});
  worker.postMessage(photo);
 });}finally{heicBusy=false;}
}
/** Upright JPEG without EXIF/GPS. HEIC fallback uses a bounded worker and bundled libheif. */
export async function normalizePhoto(photo:Buffer):Promise<Buffer>{
 const pipeline=(image:Sharp)=>image.rotate().resize({width:1536,height:1536,fit:"inside",withoutEnlargement:true}).jpeg({quality:85}).toBuffer();
 try{return await pipeline(sharp(photo,{limitInputPixels:40000000}));}
 catch(error){if(!isHeic(photo))throw error;
  const decoded=await decodeHeic(photo);
  return pipeline(sharp(Buffer.from(decoded.data),{raw:{width:decoded.width,height:decoded.height,channels:4}}));
 }
}
