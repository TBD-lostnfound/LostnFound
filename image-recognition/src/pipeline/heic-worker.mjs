import {parentPort} from 'node:worker_threads';
import decode from 'heic-decode';
parentPort.once('message',async bytes=>{
 let images;
 try{
  images=await decode.all({buffer:new Uint8Array(bytes)});
  const image=images[0];
  if(!image||image.width*image.height>40000000||image.width<1||image.height<1)throw Error('Photo dimensions exceed the limit.');
  const decoded=await image.decode(),data=new Uint8Array(decoded.data);
  parentPort.postMessage({width:decoded.width,height:decoded.height,data},[data.buffer]);
 }catch{parentPort.postMessage({error:'HEIC could not be decoded. Export this photo as JPEG and try again.'});}
 finally{images?.dispose();}
});
