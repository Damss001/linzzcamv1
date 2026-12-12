(() => {
const $ = id => document.getElementById(id);
const video = $('cameraVideo'), canvas = $('liveCanvas'), ctx = canvas.getContext('2d');
const filters = [
 {name:'Original',css:'none',swatch:'linear-gradient(135deg,#4c5965,#d5b58e)'},
 {name:'Vivid',css:'saturate(1.45) contrast(1.08)',swatch:'linear-gradient(135deg,#ed695a,#e9c26a)'},
 {name:'Warm',css:'sepia(.2) saturate(1.22)',swatch:'linear-gradient(135deg,#794a32,#e9b36b)'},
 {name:'Cool',css:'hue-rotate(-12deg) saturate(.92)',swatch:'linear-gradient(135deg,#31577d,#9bc8df)'},
 {name:'Rich',css:'contrast(1.28) saturate(1.2)',swatch:'linear-gradient(135deg,#263e30,#b28a50)'},
 {name:'Dramatic',css:'contrast(1.48) saturate(.78)',swatch:'linear-gradient(135deg,#20232d,#a6a6aa)'},
 {name:'Golden',css:'sepia(.32) saturate(1.35) hue-rotate(-8deg)',swatch:'linear-gradient(135deg,#a05b24,#f3d18a)'},
 {name:'Teal',css:'hue-rotate(-18deg) saturate(1.22) contrast(1.06)',swatch:'linear-gradient(135deg,#164d51,#8cc0a6)'},
 {name:'Mono',css:'grayscale(1)',swatch:'linear-gradient(135deg,#25252a,#c7c7c7)'},
 {name:'Noir',css:'grayscale(1) contrast(1.55) brightness(.9)',swatch:'linear-gradient(135deg,#050505,#777)'}
];
let stream=null, facing='environment', zoom=1, filterIndex=0, mode='PHOTO', exposure=0, grid=false, timer=0, autoDownload=true, recording=false, recorder=null, chunks=[], media=[], frame=0, flashOn=false;
filters.forEach((f,i)=>{const b=document.createElement('button');b.className='filter-choice'+(i===0?' active':'');b.innerHTML=`<div class="filter-preview" style="background:${f.swatch}"></div>${f.name}`;b.addEventListener('click',()=>selectFilter(i));$('filterStrip').append(b)});
function selectFilter(i){filterIndex=i;document.querySelectorAll('.filter-choice').forEach((b,n)=>b.classList.toggle('active',n===i));}
function notify(text){const t=$('toast');t.textContent=text;t.classList.add('show');clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.classList.remove('show'),1900)}
async function startCamera(){
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Kamera tidak didukung. Buka website melalui HTTPS di browser terbaru.');
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080}}});
  video.srcObject=stream;await video.play();
  $('cameraPlaceholder').hidden=true;
  const track=stream.getVideoTracks()[0],caps=track.getCapabilities?.();
  $('flashBtn').disabled=!(caps&&caps.torch);
  if(canvas.width!==video.videoWidth){canvas.width=video.videoWidth||1280;canvas.height=video.videoHeight||720}
  cancelAnimationFrame(frame);renderFrame();
  notify('Kamera aktif');
 }catch(e){notify(e.name==='NotAllowedError'?'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser.':e.message||'Kamera gagal dibuka');}
}
function renderFrame(){
 if(!stream||video.readyState<2){frame=requestAnimationFrame(renderFrame);return}
 const w=video.videoWidth||1280,h=video.videoHeight||720;
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const cropW=w/zoom,cropH=h/zoom,sx=(w-cropW)/2,sy=(h-cropH)/2;
 ctx.save();ctx.clearRect(0,0,w,h);
 ctx.filter=filters[filterIndex].css+` brightness(${Math.max(.5,Math.min(1.5,1+exposure/100))})`;
 if(facing==='user'){ctx.translate(w,0);ctx.scale(-1,1)}
 ctx.drawImage(video,sx,sy,cropW,cropH,0,0,w,h);ctx.restore();
 frame=requestAnimationFrame(renderFrame);
}
$('startCameraBtn').onclick=startCamera;
$('switchCameraBtn').onclick=async()=>{facing=facing==='environment'?'user':'environment';await startCamera()};
$('zoomControl').addEventListener('click',e=>{const b=e.target.closest('button[data-zoom]');if(!b)return;zoom=Number(b.dataset.zoom);$('zoomControl').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b))});
$('gridBtn').onclick=()=>{grid=!grid;$('gridOverlay').classList.toggle('visible',grid);$('gridBtn').textContent=grid?'GRID ON':'GRID OFF'};
$('ratioBtn').onclick=()=>notify('Rasio tampilan mengikuti sensor kamera perangkat');
$('flashBtn').onclick=async()=>{if(!stream)return notify('Buka kamera dulu');const track=stream.getVideoTracks()[0];try{const caps=track.getCapabilities?.();if(!caps?.torch)return notify('Flash tidak didukung kamera/browser ini');flashOn=!flashOn;await track.applyConstraints({advanced:[{torch:flashOn}]});$('flashBtn').style.color=flashOn?'var(--gold)':'';notify(flashOn?'Flash ON':'Flash OFF')}catch{notify('Flash tidak dapat diaktifkan')}};
$('exposureRange').oninput=e=>{exposure=Number(e.target.value);$('exposureValue').textContent=(exposure/10).toFixed(1)};
$('resetFilterBtn').onclick=()=>{selectFilter(0);exposure=0;$('exposureRange').value=0;$('exposureValue').textContent='0.0'};
$('modeStrip').onclick=e=>{const b=e.target.closest('button[data-mode]');if(!b)return;mode=b.dataset.mode;$('modeStrip').querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));$('shutterBtn').classList.toggle('video',mode==='VIDEO'||mode==='CINEMATIC');notify('Mode '+mode)};
$('timerBtn').onclick=()=>{timer=timer===0?3:timer===3?10:0;$('timerBtn').textContent='TIMER '+(timer?timer+'S':'OFF')};
$('saveModeBtn').onclick=()=>{autoDownload=!autoDownload;$('saveModeBtn').textContent='AUTO DOWNLOAD '+(autoDownload?'ON':'OFF')};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function addMedia(blob,type,ext){const name='LinzzCam_'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+ext;const url=URL.createObjectURL(blob);media.unshift({blob,url,type,name});renderGallery();if(type==='photo'){$('lastImage').src=url;$('lastImage').hidden=false;$('lastThumb').hidden=true}if(autoDownload)download(blob,name);notify(type==='photo'?'Foto tersimpan':'Video selesai')}
async function takePhoto(){if(!stream)return notify('Buka kamera terlebih dahulu');if(timer){const seconds=timer;notify('Foto dalam '+seconds+' detik');await new Promise(r=>setTimeout(r,seconds*1000))}canvas.toBlob(blob=>blob?addMedia(blob,'photo','jpg'):notify('Gagal mengambil foto'),'image/jpeg',.95)}
function recordVideo(){if(!stream)return notify('Buka kamera terlebih dahulu');if(!window.MediaRecorder||!canvas.captureStream)return notify('Rekaman video tidak didukung browser ini');if(!recording){const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(x=>MediaRecorder.isTypeSupported(x));if(!mime)return notify('Format video tidak didukung');chunks=[];recorder=new MediaRecorder(canvas.captureStream(30),{mimeType:mime});recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>addMedia(new Blob(chunks,{type:mime}),'video','webm');recorder.start();recording=true;$('shutterBtn').classList.add('recording');notify('Sedang merekam…')}else{recorder.stop();recording=false;$('shutterBtn').classList.remove('recording')}}
$('shutterBtn').onclick=()=>{if(mode==='VIDEO'||mode==='CINEMATIC')recordVideo();else takePhoto()};
$('viewfinder').addEventListener('click',e=>{if(e.target.closest('button')||!stream)return;const r=$('viewfinder').getBoundingClientRect(),f=$('focusBox');f.style.left=(e.clientX-r.left)+'px';f.style.top=(e.clientY-r.top)+'px';f.classList.add('visible');setTimeout(()=>f.classList.remove('visible'),900)});
function renderGallery(){const gridEl=$('galleryGrid');gridEl.innerHTML='';$('galleryCount').textContent=media.length;$('gallerySubtitle').textContent=media.length+' item dalam sesi ini';if(!media.length){gridEl.innerHTML='<div class="empty-gallery">Belum ada foto atau video.<br>Ambil foto untuk mulai mengisi galeri.</div>';return}media.forEach(item=>{const card=document.createElement('div');card.className='media-card';const el=document.createElement(item.type==='photo'?'img':'video');el.src=item.url;if(item.type==='video')el.muted=true;card.append(el);const btn=document.createElement('button');btn.textContent='↓';btn.title='Unduh media';btn.onclick=()=>download(item.blob,item.name);card.append(btn);gridEl.append(card)})}
function openGallery(){$('galleryPanel').classList.add('open');renderGallery()}
$('openGalleryBtn').onclick=openGallery;$('galleryCountBtn').onclick=openGallery;$('closeGalleryBtn').onclick=()=>$('galleryPanel').classList.remove('open');
window.addEventListener('pagehide',()=>{if(stream)stream.getTracks().forEach(t=>t.stop())});
})();
