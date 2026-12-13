(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const video = $("cameraVideo"), canvas = $("liveCanvas"), ctx = canvas.getContext("2d", {alpha:false});
  const placeholder = $("cameraPlaceholder"), message = $("cameraMessage"), shutter = $("shutterBtn");
  let stream = null, running = false, facingMode = "environment", raf = 0;
  let zoom = 1, exposure = 0, currentFilter = "NORMAL", currentMode = "PHOTO";
  let flashOn = false, liveOn = true, hdrOn = false, gridOn = false, watermarkOn = false;
  let ratioIndex = 0, timerSeconds = 0, recorder = null, chunks = [], gallery = [], toastTimer = 0;
  const ratios = ["4:3", "16:9", "1:1"];
  const filters = [
    ["NORMAL","none"],["WARM","sepia(.22) saturate(1.25)"],["COOL","saturate(.85) hue-rotate(12deg)"],
    ["VINTAGE","sepia(.48) contrast(1.08)"],["MONO","grayscale(1)"],["FADE","contrast(.82) brightness(1.08) saturate(.75)"],
    ["VIVID","saturate(1.55) contrast(1.08)"],["DREAM","brightness(1.12) saturate(1.2)"]
  ];
  const notify = text => {
    $("toast").textContent = text; $("toast").classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2100);
  };
  function resizeCanvas(){
    const r=canvas.getBoundingClientRect(), d=Math.min(devicePixelRatio||1,2);
    const w=Math.max(1,Math.round(r.width*d)),h=Math.max(1,Math.round(r.height*d));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  }
  function drawFrame(){
    if(!running||video.readyState<2){raf=requestAnimationFrame(drawFrame);return;}
    resizeCanvas();
    const w=canvas.width,h=canvas.height,vw=video.videoWidth,vh=video.videoHeight;
    if(!vw||!vh){raf=requestAnimationFrame(drawFrame);return;}
    let targetRatio=ratios[ratioIndex]==="16:9"?16/9:ratios[ratioIndex]==="1:1"?1:4/3;
    let frameW=w,frameH=h;
    if(w/h>targetRatio) frameW=h*targetRatio; else frameH=w/targetRatio;
    const scale=Math.max(frameW/vw,frameH/vh)*zoom;
    const sw=frameW/scale,sh=frameH/scale,sx=(vw-sw)/2,sy=(vh-sh)/2;
    ctx.save();ctx.fillStyle="#050507";ctx.fillRect(0,0,w,h);
    ctx.filter=`${filters.find(f=>f[0]===currentFilter)?.[1]||"none"} brightness(${1+exposure/100})`;
    if(facingMode==="user"){ctx.translate(w,0);ctx.scale(-1,1);}
    ctx.drawImage(video,sx,sy,sw,sh,(w-frameW)/2,(h-frameH)/2,frameW,frameH);
    ctx.restore();
    if(watermarkOn){ctx.save();ctx.font=`${Math.max(12,w*.025)}px sans-serif`;ctx.fillStyle="#ffffffb8";ctx.fillText("LINZZCAM",18,h-20);ctx.restore();}
    raf=requestAnimationFrame(drawFrame);
  }
  async function startCamera(){
    if(!navigator.mediaDevices?.getUserMedia){message.textContent="Browser tidak mendukung kamera. Gunakan HTTPS.";notify("Kamera membutuhkan HTTPS");return;}
    try{
      if(stream) stream.getTracks().forEach(t=>t.stop());
      stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facingMode},width:{ideal:1920},height:{ideal:1080}}});
      video.srcObject=stream;await video.play();running=true;placeholder.hidden=true;
      $("flashBtn").disabled=false;cancelAnimationFrame(raf);drawFrame();updateFlashSupport();notify("Kamera aktif");
    }catch(err){
      let msg="Tidak bisa membuka kamera. Periksa izin kamera browser.";
      if(err.name==="NotAllowedError")msg="Izin kamera ditolak. Izinkan kamera di pengaturan browser.";
      if(err.name==="NotFoundError")msg="Kamera tidak ditemukan di perangkat ini.";
      message.textContent=msg;placeholder.hidden=false;notify(msg);
    }
  }
  function updateFlashSupport(){
    const track=stream?.getVideoTracks()[0],caps=track?.getCapabilities?.();
    $("flashBtn").disabled=!caps?.torch;
    if(!caps?.torch&&flashOn){flashOn=false;updateToggles();}
  }
  async function setFlash(value){
    const track=stream?.getVideoTracks()[0],caps=track?.getCapabilities?.();
    if(!track||!caps?.torch){flashOn=false;updateToggles();notify("Torch flash tidak didukung kamera ini");return;}
    try{await track.applyConstraints({advanced:[{torch:value}]});flashOn=value;updateToggles();notify(value?"Flash ON":"Flash OFF");}
    catch(e){flashOn=false;updateToggles();notify("Flash gagal diaktifkan");}
  }
  function updateToggles(){
    $("flashBtn").classList.toggle("active",flashOn);$("flashQuickBtn").classList.toggle("active",flashOn);
    $("liveBtn").classList.toggle("active",liveOn);$("toolFlash").classList.toggle("active",flashOn);
    $("toolLive").classList.toggle("active",liveOn);$("toolHdr").classList.toggle("active",hdrOn);
    $("toolGrid").classList.toggle("active",gridOn);$("toolWatermark").classList.toggle("active",watermarkOn);
    $("liveIndicator").classList.toggle("on",liveOn);
    $("flashStatus").textContent=flashOn?"ON":"OFF";$("liveStatus").textContent=liveOn?"ON":"OFF";
    $("hdrStatus").textContent=hdrOn?"ON":"OFF";$("gridStatus").textContent=gridOn?"ON":"OFF";
    $("watermarkStatus").textContent=watermarkOn?"ON":"OFF";
    $("ratioStatus").textContent=ratios[ratioIndex];$("ratioBtn").textContent=ratios[ratioIndex];
  }
  function renderFilters(){
    const strip=$("filterStrip");strip.innerHTML="";
    filters.forEach(([name,css])=>{
      const b=document.createElement("button");b.type="button";b.className="filter-choice"+(name===currentFilter?" active":"");
      const p=document.createElement("div");p.className="filter-preview";p.style.filter=css;
      const t=document.createElement("span");t.textContent=name;b.append(p,t);
      b.addEventListener("click",()=>{currentFilter=name;renderFilters();});strip.appendChild(b);
    });
  }
  function downloadBlob(blob,name){
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function addMedia(blob,type,name){
    const url=URL.createObjectURL(blob),item={url,type,blob,name};gallery.unshift(item);
    $("galleryCount").textContent=gallery.length;$("lastThumb").hidden=true;$("lastImage").hidden=false;
    if(type==="photo"||type==="live")$("lastImage").src=url;
    renderGallery();
  }
  function captureStill(){
    return new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.95));
  }
  async function takePhoto(){
    if(!running)return notify("Buka kamera terlebih dahulu");
    if(flashOn){await new Promise(r=>setTimeout(r,100));}
    const photo=await captureStill();if(!photo)return notify("Gagal mengambil foto");
    addMedia(photo,"photo",`linzzcam-${Date.now()}.jpg`);
    if(liveOn && window.MediaRecorder && canvas.captureStream){
      try{
        const liveStream=canvas.captureStream(24),mime=["video/webm;codecs=vp9","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
        const rec=new MediaRecorder(liveStream,mime?{mimeType:mime}:undefined),parts=[];
        rec.ondataavailable=e=>{if(e.data?.size)parts.push(e.data);};
        rec.onstop=()=>{if(parts.length){const clip=new Blob(parts,{type:rec.mimeType||"video/webm"});addMedia(clip,"video",`linzzcam-live-${Date.now()}.webm`);}liveStream.getTracks().forEach(t=>t.stop());};
        rec.start();setTimeout(()=>{if(rec.state==="recording")rec.stop();},1500);
        notify("Live Photo: foto + klip singkat");
      }catch(e){notify("Foto tersimpan; Live Photo tidak didukung");}
    }else notify("Foto berhasil diambil");
  }
  function renderGallery(){
    const grid=$("galleryGrid");grid.innerHTML="";$("gallerySubtitle").textContent=`${gallery.length} media dari sesi ini`;
    if(!gallery.length){const e=document.createElement("div");e.className="empty-gallery";e.textContent="Belum ada foto atau video.";grid.append(e);return;}
    gallery.forEach(item=>{
      const card=document.createElement("div");card.className="media-card";
      const media=document.createElement(item.type==="video"?"video":"img");media.src=item.url;
      if(item.type==="video"){media.controls=true;media.playsInline=true;}else media.alt="Foto LinzzCam";
      const save=document.createElement("button");save.type="button";save.textContent="↓";save.setAttribute("aria-label","Simpan media");
      save.addEventListener("click",()=>downloadBlob(item.blob,item.name));card.append(media,save);grid.append(card);
    });
  }
  function openPanel(id,open){$(id).classList.toggle("open",open);$(id).setAttribute("aria-hidden",String(!open));}
  async function captureAction(){
    if(currentMode==="VIDEO")return toggleRecording();
    if(timerSeconds){shutter.disabled=true;for(let n=timerSeconds;n>0;n--){notify(`Foto dalam ${n}…`);await new Promise(r=>setTimeout(r,1000));}shutter.disabled=false;}
    await takePhoto();
  }
  async function toggleRecording(){
    if(!running)return notify("Buka kamera terlebih dahulu");
    if(recorder?.state==="recording"){recorder.stop();return;}
    if(!canvas.captureStream||!window.MediaRecorder)return notify("Video tidak didukung browser");
    const s=canvas.captureStream(30);chunks=[];
    try{
      const mime=["video/webm;codecs=vp9","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
      recorder=new MediaRecorder(s,mime?{mimeType:mime}:undefined);
      recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};
      recorder.onstop=()=>{const b=new Blob(chunks,{type:recorder.mimeType||"video/webm"});addMedia(b,"video",`linzzcam-video-${Date.now()}.webm`);s.getTracks().forEach(t=>t.stop());shutter.classList.remove("recording");notify("Video tersimpan");};
      recorder.start();shutter.classList.add("recording");notify("Merekam… tekan shutter untuk berhenti");
    }catch(e){s.getTracks().forEach(t=>t.stop());notify("Tidak dapat memulai rekaman");}
  }
  async function setZoom(value){
    if(value===.5){
      const track=stream?.getVideoTracks()[0],min=track?.getCapabilities?.().zoom?.min;
      if(min===undefined||min>=.5){notify("0.5× ultrawide tidak tersedia di kamera/browser ini");return;}
    }
    const track=stream?.getVideoTracks()[0],caps=track?.getCapabilities?.();
    if(value<1 && caps?.zoom && caps.zoom.min<=value){
      try{await track.applyConstraints({advanced:[{zoom:value} ]});zoom=1;}catch(e){notify("Zoom ultrawide tidak tersedia");return;}
    }else zoom=value;
    $("zoomControl").querySelectorAll("button").forEach(b=>b.classList.toggle("active",Number(b.dataset.zoom)===value));
    if(value>=1 && caps?.zoom){try{await track.applyConstraints({advanced:[{zoom:Math.min(caps.zoom.max,Math.max(caps.zoom.min,value))}]});}catch(e){}}
  }

  $("startCameraBtn").addEventListener("click",startCamera);
  $("shutterBtn").addEventListener("click",captureAction);
  $("switchCameraBtn").addEventListener("click",async()=>{facingMode=facingMode==="environment"?"user":"environment";if(running)await startCamera();else notify("Kamera "+(facingMode==="user"?"depan":"belakang")+" dipilih");});
  $("zoomControl").addEventListener("click",e=>{const b=e.target.closest("[data-zoom]");if(b)setZoom(Number(b.dataset.zoom));});
  $("flashBtn").addEventListener("click",()=>setFlash(!flashOn));
  $("flashQuickBtn").addEventListener("click",()=>setFlash(!flashOn));
  $("liveBtn").addEventListener("click",()=>{liveOn=!liveOn;updateToggles();});
  $("hdrBtn").addEventListener("click",()=>{hdrOn=!hdrOn;updateToggles();notify("HDR "+(hdrOn?"ON":"OFF")+" (simulasi tampilan)");});
  $("ratioBtn").addEventListener("click",()=>{ratioIndex=(ratioIndex+1)%ratios.length;updateToggles();});
  $("gridBtn").addEventListener("click",()=>{gridOn=!gridOn;$("gridOverlay").classList.toggle("visible",gridOn);$("gridBtn").textContent=gridOn?"GRID ON":"GRID OFF";updateToggles();});
  $("timerBtn").addEventListener("click",()=>{timerSeconds=timerSeconds===0?3:timerSeconds===3?10:0;$("timerBtn").textContent=timerSeconds?`TIMER ${timerSeconds}S`:"TIMER OFF";});
  $("exposureRange").addEventListener("input",e=>{exposure=Number(e.target.value);const v=(exposure/10).toFixed(1);$("exposureValue").textContent=v;$("evReadout").textContent="EV "+v;$("exposureBtn").textContent="EV "+v;$("exposureStatus").textContent=v;});
  $("exposureBtn").addEventListener("click",()=>{$("exposureSetting").classList.toggle("open");openPanel("toolsPanel",true);});
  $("resetFilterBtn").addEventListener("click",()=>{currentFilter="NORMAL";exposure=0;$("exposureRange").value=0;$("exposureValue").textContent="0.0";$("evReadout").textContent="EV 0.0";renderFilters();});
  $("modeStrip").addEventListener("click",e=>{const b=e.target.closest("[data-mode]");if(!b)return;if(recorder?.state==="recording"&&b.dataset.mode!=="VIDEO")return notify("Hentikan video terlebih dahulu");currentMode=b.dataset.mode;$("modeStrip").querySelectorAll("button").forEach(x=>x.classList.toggle("selected",x===b));shutter.classList.toggle("video",currentMode==="VIDEO");});
  ["openToolsBtn","openToolsBtn2"].forEach(id=>$(id).addEventListener("click",()=>openPanel("toolsPanel",true)));
  $("closeToolsBtn").addEventListener("click",()=>openPanel("toolsPanel",false));
  $("toolFlash").addEventListener("click",()=>setFlash(!flashOn));
  $("toolLive").addEventListener("click",()=>{liveOn=!liveOn;updateToggles();});
  $("toolRatio").addEventListener("click",()=>{ratioIndex=(ratioIndex+1)%ratios.length;updateToggles();});
  $("toolHdr").addEventListener("click",()=>{hdrOn=!hdrOn;updateToggles();});
  $("toolGrid").addEventListener("click",()=>{gridOn=!gridOn;$("gridOverlay").classList.toggle("visible",gridOn);updateToggles();});
  $("toolExposure").addEventListener("click",()=>$("exposureSetting").classList.toggle("open"));
  $("toolStyle").addEventListener("click",()=>notify("Gaya standar aktif"));
  $("toolFilter").addEventListener("click",()=>{openPanel("toolsPanel",false);$("filterStrip").scrollIntoView({behavior:"smooth",block:"nearest"});});
  $("toolGlass").addEventListener("click",()=>notify("Glass default aktif"));
  $("toolTimer").addEventListener("click",()=>{timerSeconds=timerSeconds===0?3:timerSeconds===3?10:0;$("timerBtn").textContent=timerSeconds?`TIMER ${timerSeconds}S`:"TIMER OFF";notify("Timer "+(timerSeconds?timerSeconds+" detik":"OFF"));});
  $("toolWatermark").addEventListener("click",()=>{watermarkOn=!watermarkOn;updateToggles();});
  $("toolAbout").addEventListener("click",()=>notify("LinzzCam Pro — kamera web mobile"));
  $("nightBtn").addEventListener("click",()=>notify("Mode malam: gunakan pencahayaan cukup"));
  $("openGalleryBtn").addEventListener("click",()=>openPanel("galleryPanel",true));
  $("galleryCountBtn").addEventListener("click",()=>openPanel("galleryPanel",true));
  $("closeGalleryBtn").addEventListener("click",()=>openPanel("galleryPanel",false));
  $("viewfinder").addEventListener("click",e=>{if(!running||e.target.closest("button,input"))return;const r=$("viewfinder").getBoundingClientRect(),box=$("focusBox");box.style.left=(e.clientX-r.left)+"px";box.style.top=(e.clientY-r.top)+"px";box.classList.add("visible");setTimeout(()=>box.classList.remove("visible"),900);});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&recorder?.state==="recording")recorder.stop();});
  window.addEventListener("resize",()=>{if(running)resizeCanvas();});
  window.addEventListener("beforeunload",()=>{if(stream)stream.getTracks().forEach(t=>t.stop());gallery.forEach(i=>URL.revokeObjectURL(i.url));});
  renderFilters();renderGallery();updateToggles();
})();
