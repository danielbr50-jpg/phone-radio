/* Decode pairing QR codes on-device. Frames are never uploaded. */
(function(root){
  'use strict';
  function parse(value){
    const text=String(value||'').trim();
    if(NCWire.valid(NCWire.clean(text)))return NCWire.clean(text);
    try{
      const url=new URL(text);
      if(url.origin!==location.origin || url.pathname.replace(/\/$/,'')!==location.pathname.replace(/\/$/,''))return null;
      const code=NCWire.clean(new URLSearchParams(url.hash.slice(1)).get('pair'));
      return NCWire.valid(code)?code:null;
    }catch{return null}
  }
  function start({video,onCode,onError}){
    let stopped=false,stream=null,timer=null;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    function stop(){
      if(stopped)return;
      stopped=true;clearTimeout(timer);
      stream?.getTracks().forEach(t=>t.stop());
      video.pause();video.srcObject=null;
    }
    function fail(message){if(stopped)return;stop();onError(message)}
    function frame(){
      if(stopped)return;
      if(video.readyState>=2 && video.videoWidth && ctx){
        const scale=Math.min(1,720/video.videoWidth);
        canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
        try{
          ctx.drawImage(video,0,0,canvas.width,canvas.height);
          const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
          const qr=root.jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
          if(qr){
            const code=parse(qr.data);
            if(code){stop();onCode(code);return}
          }
        }catch{fail('Could not read the camera. Try scanning again.');return}
      }
      timer=setTimeout(frame,180);
    }
    (async()=>{
      if(!navigator.mediaDevices?.getUserMedia){fail('Camera access needs the HTTPS app in a supported browser. You can enter the code below.');return}
      if(!ctx||typeof root.jsQR!=='function'){fail('Scanner not loaded. Reopen the app or enter the code below.');return}
      try{
        const camera=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
        if(stopped){camera.getTracks().forEach(t=>t.stop());return}
        stream=camera;video.muted=true;video.playsInline=true;video.srcObject=stream;
        await video.play();
        if(!stopped)frame();
      }catch(e){
        const message=e.name==='NotAllowedError'?'Camera access was denied. Allow the camera in your browser or app settings, then try again.':
          e.name==='NotFoundError'?'No camera was found. You can enter the code instead.':
          e.name==='NotReadableError'?'The camera is in use. Close the other camera app and try again.':
          'Could not open the camera. Try again or enter the code.';
        fail(message);
      }
    })();
    return {stop};
  }
  root.NCScan={parse,start};
})(globalThis);

