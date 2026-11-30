import {parentPort} from 'node:worker_threads';
import {createWorker,PSM} from 'tesseract.js';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';
const require=createRequire(import.meta.url);
parentPort.once('message',async({photo,width,height,mode})=>{
 let worker;
 try{
  worker=await createWorker('eng',1,{langPath:join(dirname(require.resolve('@tesseract.js-data/eng/package.json')),'4.0.0'),cacheMethod:'none',gzip:true,errorHandler:()=>{}});
  await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO});
  const result=await worker.recognize(Buffer.from(photo),{},{blocks:true,text:true});
  if(mode==='serial'){
   const text=result.data.text??'',candidates=[...text.matchAll(/(?:serial(?:\s*(?:number|no\.?))?|s\s*\/\s*n|\bsn)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{5,39})/gi)].map(m=>m[1].toUpperCase());
   parentPort.postMessage({candidates:[...new Set(candidates)].slice(0,8)});return;
  }
  const regions=[];
  for(const block of result.data.blocks??[])for(const paragraph of block.paragraphs??[])for(const line of paragraph.lines??[]){
   if(!line.text?.trim()||line.confidence<20)continue;
   const b=line.bbox,pad=5,x=Math.max(0,b.x0-pad),y=Math.max(0,b.y0-pad);
   regions.push({x:x/width,y:y/height,width:(Math.min(width,b.x1+pad)-x)/width,height:(Math.min(height,b.y1+pad)-y)/height});
  }
  // Only coordinates leave the OCR worker. Recognized private strings are not stored/logged.
  parentPort.postMessage({regions:regions.slice(0,100),count:regions.length});
 }catch{parentPort.postMessage({error:'Automatic text detection is unavailable.'});}
 finally{await worker?.terminate();}
});
