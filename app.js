// Review and CSV helpers
const Fruit=(()=>{
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function total(records){
 let green=0,red=0;
 for(const t of records)if(!t.skip){if(t.red)red++;else green++;}
 return {green,red,total:green+red};
}
function rowsFor(tracks){
 return tracks.map((t,i)=>{
   const best=t.points.reduce((a,p)=>a.score>=p.score?a:p);
   const red=t.points.some(p=>p.red);
   return {id:i+1,auto:red,red,skip:false,manual:false,points:t.points,best};
 });
}
function csv(rows,method,mode,partial,width,height,kind='detail',threshold=''){
 const {green,red,total:count}=total(rows);
 const header=['method','input','status','width_px','height_px','cutoff','total_fruits','green','red_incl_partial'];
 const summary=[method,mode,partial?'partial':'complete',width,height,threshold,count,green,red];
 const result=[];
 if(kind==='summary')result.push(header,summary);
 else {
  result.push(['method','input','status','width_px','height_px','cutoff','id','origin','automatic','reviewed','included','sightings','first_s','last_s','best_s','x_center_px','y_center_px','width_box_px','height_box_px','score','max_red_fraction']);
  for(const t of rows){
   const b=t.best,pts=t.points;
   result.push([...summary.slice(0,6),t.id,t.manual?'manual':'detector',t.manual?'':t.auto?'red':'green',t.red?'red':'green',+!t.skip,pts.length,pts[0].t,pts.at(-1).t,b.t,b.x,b.y,b.w,b.h,t.manual?'':b.score.toFixed(4),t.manual?'':Math.max(...pts.map(p=>p.patch)).toFixed(4)]);
  }
 }
 return result.map(row=>row.join(',')).join('\r\n')+'\r\n';
}
return {rowsFor,total,csv,clamp};
})();
if(typeof module!=='undefined')module.exports=Fruit;

(()=>{
'use strict';
const root=document.getElementById('fruit-app'),$=id=>root.querySelector('#'+id);
const put=(id,t)=>$(id).textContent=t,show=(id,b)=>$(id).hidden=!b;
const press=(id,b)=>$(id).setAttribute('aria-pressed',String(!!b));
// A Windows launch uses a transient localhost capability, never an HF token.
const local=root.dataset.engine==='local';
const route=location.hash.match(/^#gpu=(\d{4,5})\.([A-Za-z0-9_-]{38})$/);
const remote=!!(route&&location.origin==='https://shubhamrlbcau-bot.github.io'&&Number(route[1])>=1024&&Number(route[1])<=65535);
if(route)history.replaceState(null,'',location.pathname+location.search);
const gpu=local||remote,method=gpu?'SAM 3 · GPU':'Browser estimate',defaultCut=gpu ? .60 : .65;
const endpoint=remote?'http://127.0.0.1:'+route[1]:'';
const key=local?'__SESSION__':remote?route[2]:'';
const {total,rowsFor,clamp,csv}=Fruit;
const scene=$('scene'),detail=$('detail'),dlg=$('dialog');

const empty=mode=>({mode,fps:5,source:null,url:null,records:[],frame:0,times:[],cur:null,history:[],cut:defaultCut,visible:true,ready:false,zoom:1,panX:0,panY:0});
const pages={image:empty('image'),video:empty('video')};
let active=pages.image,busy=false,stopped=false,adding=false,playing=false,timer,request=0,drag=null,afterConfirm;
const video=()=>active.mode==='video';
const warn=t=>{put('notice',t||'');show('notice',!!t);};
const detailColor=t=>t.skip?'Excluded':t.red?'Red':'Green';
put('method',method);
$('sam').onclick=()=>dialog('sam',gpu?'SAM 3 on this PC':'Count with SAM 3');
show('paired',gpu);show('setup',!gpu);
put('samLabel',gpu?'SAM 3 · GPU':'Use SAM 3');
show('demo',!gpu);
$('demo').onclick=()=>runExample();

put('colorHelp','A connected red patch must cover at least 1% of the fruit mask and at least four pixels to count as red. Other fruit defaults to green. Check shadows, glare and overlapping tomatoes by eye.');
put('filterExplain','SAM 3 looks for tomato fruit across the full frame. A lower cutoff includes more candidates and may also include leaves.');
$('cutoff').min=gpu?'.30':'.56';
put('detectHelp','SAM 3 looks for tomato fruit. Overlaps, glare and leaves can cause duplicate or missing detections. Check each box before using the count.');
put('privacy',gpu?'SAM 3 runs on this PC.':'Color and shape estimate · Files stay on this device');
if(!gpu){
 put('colorHelp','A connected red patch covering at least 1% of the estimated fruit area and four pixels puts it in the red group. Other fruit defaults to green. Check small patches and overlapping fruit.');
 put('detectHelp','Browser estimates use color, roundness and texture. Leaves and field markings can look like fruit. Dark or hidden tomatoes may be missed. Check each numbered box.');
 put('filterExplain','The browser checks color and shape. Lower the score to see more candidates. Check for leaves and background markings.');
}
function dialog(id,title){
 for(const name of ['help','filter','replace','sam'])show(name+'Body',name===id);
 put('dialogTitle',title);pause();if(!dlg.open)dlg.showModal();
}
$('dismiss').onclick=()=>dlg.close();
$('help').onclick=()=>dialog('help','Field guide');
function confirmChange(text,fn){
 if(!active.history.length){fn();return;}
 afterConfirm=fn;put('replaceText',text+' Export your CSV first if you need a copy.');dialog('replace','Discard current edits?');
}
$('replace').onclick=()=>{dlg.close();if(afterConfirm)afterConfirm();afterConfirm=null;};
$('cancelReplace').onclick=()=>dlg.close();
function download(content,name,type){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
 a.href=url;a.download=name;root.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
$('save').onclick=()=>{
 const a=active;if(!a.ready||busy)return;
 const type=$('format').value;
 download('\ufeff'+csv(a.records,gpu?'SAM3':'color_shape',a.mode,a.partial,a.w,a.h,type,a.cut),
  a.name.replace(/\.[^.]+$/,'')+'-fruit-'+type+'.csv','text/csv;charset=utf-8');
};
function pause(){playing=false;clearTimeout(timer);put('play','Play');}
function resetView(a){a.zoom=1;a.panX=a.panY=0;}
function refresh(){
 const a=active,v=video(),ok=a.ready,t=a.cur;
 for(const m of ['image','video']){
  press(m+'Tab',m===a.mode);$(m+'Tab').disabled=busy;
 }
 $('picker').accept=v?'video/mp4,video/webm,video/quicktime':'image/png,image/jpeg,image/webp';
 put('chooseText',v?'Open video':'Open image');put('browse',v?'Choose video':'Choose image');
 put('introText',v?'Track each tomato during one continuous pass along a row.':'Count green and red tomatoes, then review the numbered boxes.');
 put('emptyTitle',v?'Count tomatoes in a video':'Count tomatoes in a photo');
 put('demo',v?'Try an illustrated video':'Try an illustrated photo');
 put('emptyHelp',v?'Drop an MP4, MOV or WebM here. Choose one pass along a row.':'Drop a JPG, PNG or WebP here to estimate the fruit count.');
 for(const id of ['settings','choose','browse','sam','demo','help'])$(id).disabled=busy;
 for(const id of ['save','visibility','add','format'])$(id).disabled=busy||!ok;
 $('undoBtn').disabled=busy||!a.history.length;
 show('scene',ok&&!busy);show('empty',!ok&&!busy);show('wait',busy);show('stop',busy&&v);show('zoomTools',ok&&!busy);show('scrub',v&&ok&&!busy);
 show('selected',!!t&&!busy);show('none',!t||busy);
 put('none',busy?'You can review fruit IDs after processing stops.':ok?'No fruit passed the cutoff. Use Add fruit or try a lower score.':'Open a file to review individual tomatoes.');
 press('add',adding);press('visibility',a.visible);
 $('visibility').title=a.visible?'Hide markers':'Show markers';
 $('visibility').setAttribute('aria-label',$('visibility').title);
 $('stage').classList.toggle('adding',adding);
 put('filename',ok?a.name:(v?'MP4, WebM or MOV':'JPG, PNG or WebP'));
 put('resolution',ok?a.w+' × '+a.h+' px':'');
 const nums=total(a.records);
 put('allN',ok?nums.total:'—');put('greenN',ok?nums.green:'—');put('redN',ok?nums.red:'—');
 put('unit',v?'tracked fruits':'total fruits');
 $('greenBar').style.width=(nums.total?nums.green/nums.total*100:0)+'%';
 $('redBar').style.width=(nums.total?nums.red/nums.total*100:0)+'%';
 if(t){
  const select=$('fruitID');
  select.replaceChildren(...a.records.map(r=>new Option('Fruit '+r.id+' · '+detailColor(r),r.id)));
  select.value=String(t.id);
  press('green',!t.red);press('red',t.red);
  put('exclude',t.skip?'Restore':'Exclude');
  put('score',t.manual?'Added by hand':(gpu?'SAM 3':'Shape')+' score '+t.best.score.toFixed(2)+(v?' · '+t.points.length+' views':''));
  $('green').disabled=$('red').disabled=t.skip;
 }
 const excluded=a.records.filter(r=>r.skip).length,added=a.records.filter(r=>r.manual&&!r.skip).length;
 put('editSummary',a.ready&&a.history.length?String(added)+' added · '+excluded+' excluded':'');
 put('tip',adding?'Click the center of a missed tomato. A new ID starts as green.':v?a.fps+' frames/s · Confirmed IDs count once per clip.':ok?'Select a box to inspect it. Zoom in and drag to see fruit near the edges.':'Use a full-frame image with visible fruit.');
 if(ok&&v){$('time').max=String(a.times.length-1);$('time').value=String(a.frame);put('seconds',a.times[a.frame].toFixed(1)+' s');}
 if(ok)draw();
}
function displayRows(a){
 const at=a.times[a.frame];return a.records.flatMap(t=>{
 const point=t.points.find(p=>p.t===at);return point?[{t,p:point}]:[];
 });
}
function view(a,W,H){
 const k=Math.min(W/a.w,H/a.h)*a.zoom,dx=Math.max(0,(a.w*k-W)/2),dy=Math.max(0,(a.h*k-H)/2);
 a.panX=clamp(a.panX,-dx,dx);a.panY=clamp(a.panY,-dy,dy);
 return {k,x:(W-a.w*k)/2+a.panX,y:(H-a.h*k)/2+a.panY};
}
function draw(){
 const a=active;if(!a.ready||scene.hidden||busy)return;
 const W=scene.clientWidth,H=scene.clientHeight,d=Math.min(2,window.devicePixelRatio||1);
 if(!W||!H)return;
 const {k,x,y}=view(a,W,H);scene.width=Math.round(W*d);scene.height=Math.round(H*d);
 const c=scene.getContext('2d');c.scale(d,d);c.fillStyle='#e9eee7';c.fillRect(0,0,W,H);c.drawImage(a.raw,x,y,a.w*k,a.h*k);
 put('fit',Math.round(a.zoom*100)+'%');$('smaller').disabled=a.zoom<=1;$('larger').disabled=a.zoom>=4;
 $('stage').classList.toggle('zoomed',a.zoom>1);
 const points=displayRows(a);
 if(a.visible){
  points.sort((b,c)=>Number(b.t===a.cur)-Number(c.t===a.cur));
  for(const {t,p} of points){
    const focused=a.cur===t,col=t.skip?'#d0d4d3':t.red?'#ff7257':'#bafa78';
    const bw=Math.max(13,p.w*k),bh=Math.max(13,p.h*k);
    const l=x+p.x*k-bw/2,top=y+p.y*k-bh/2;
    c.save();if(t.skip)c.setLineDash([5,4]);c.strokeStyle='#11291ec9';c.lineWidth=focused?4.5:3.2;
    c.strokeRect(l,top,bw,bh);c.strokeStyle=focused?'#fff':col;c.lineWidth=focused?2.6:1.8;c.strokeRect(l,top,bw,bh);
    c.setLineDash([]);if(t.skip){c.beginPath();c.moveTo(l,top);c.lineTo(l+bw,top+bh);c.stroke();}
    if(points.length<50||focused||a.zoom>1){
     let str=String(t.id);c.font='bold 13px system-ui';
     const tw=Math.max(21,c.measureText(str).width+9),tx=l,ty=top<20?top:top-19;
     c.fillStyle=focused?'white':col;c.strokeStyle='#1e3425aa';c.lineWidth=1;
     c.beginPath();c.roundRect(tx,ty,tw,19,4);c.fill();c.stroke();
     c.fillStyle='#132d24';c.textAlign='center';c.textBaseline='middle';c.fillText(str,tx+tw/2,ty+9.4);
    }c.restore();
  }
 }
 if(a.cur){
  const p=points.find(i=>i.t===a.cur)?.p;
  const context=detail.getContext('2d'),w=detail.width;context.fillStyle='#eef3ee';context.fillRect(0,0,w,w);
  if(p){
   const D=Math.min(Math.max(p.w,p.h)*1.55,Math.min(a.w,a.h));
   context.drawImage(a.raw,clamp(p.x-D/2,0,a.w-D),clamp(p.y-D/2,0,a.h-D),D,D,0,0,w,w);
  }else{context.fillStyle='#415d51';context.font='24px system-ui';context.textAlign='center';context.fillText('Off frame',w/2,w/2+7);}
 }
}
function zoom(factor){const a=active,m=clamp(a.zoom*factor,1,4);a.panX*=m/a.zoom;a.panY*=m/a.zoom;a.zoom=m;draw();}
$('larger').onclick=()=>zoom(1.5);$('smaller').onclick=()=>zoom(1/1.5);$('fit').onclick=()=>{resetView(active);draw();};
function edit(){
 const a=active;
 a.history.push({rows:a.records.map(r=>({...r})),id:a.cur?.id,frame:a.frame});
 if(a.history.length>100)a.history.shift();
}
function chooseRow(t,jump=false){
 pause();active.cur=t;adding=false;
 if(jump){resetView(active);if(video()){seekReview(active.times.indexOf(t.best.t));}}
 refresh();
}
scene.onpointerdown=e=>{
 if(busy||!active.ready)return;pause();
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,px:active.panX,py:active.panY,moved:false};
 scene.setPointerCapture(e.pointerId);
};
scene.onpointermove=e=>{
 if(busy||!drag||drag.id!==e.pointerId)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(Math.hypot(dx,dy)>5)drag.moved=true;
 if(drag.moved&&active.zoom>1){active.panX=drag.px+dx;active.panY=drag.py+dy;draw();}
};
scene.onpointercancel=()=>drag=null;
scene.onpointerup=e=>{
 if(busy||!drag||drag.id!==e.pointerId)return;
 const moved=drag.moved;drag=null;if(moved||busy)return;
 const a=active,b=scene.getBoundingClientRect(),v=view(a,b.width,b.height),x=(e.clientX-b.left-v.x)/v.k,y=(e.clientY-b.top-v.y)/v.k;
 if(x<0||x>=a.w||y<0||y>=a.h)return;
 if(adding){
  edit();const side=Math.min(a.w,a.h)*.055,p={x,y,w:side,h:side,t:a.times[a.frame],red:false,score:0,patch:0};
  const t={id:a.records.length+1,red:false,skip:false,manual:true,best:p,points:[p]};
  a.records.push(t);a.visible=true;chooseRow(t);return;
 }
 if(!a.visible)return;
 const hit=displayRows(a).filter(({p})=>{
  const left=p.x-p.w/2,top=p.y-p.h/2;
  return (Math.abs(x-p.x)<Math.max(p.w/2,8/v.k)&&Math.abs(y-p.y)<Math.max(p.h/2,8/v.k))||
   (x>=left&&x<=left+24/v.k&&y>=top-20/v.k&&y<=top);
 }).sort((i,j)=>Math.hypot(x-i.p.x,y-i.p.y)-Math.hypot(x-j.p.x,y-j.p.y));
 if(hit.length)chooseRow(hit[0].t);
};
$('fruitID').onchange=e=>chooseRow(active.records.find(t=>t.id===Number(e.target.value)),true);
$('undoBtn').onclick=()=>{const a=active,d=a.history.pop();if(!d)return;a.records=d.rows;a.cur=a.records.find(t=>t.id===d.id);adding=false;pause();if(video())seekReview(d.frame);refresh();};
$('visibility').onclick=()=>{active.visible=!active.visible;adding=false;refresh();};
$('add').onclick=()=>{pause();adding=!adding;active.visible=true;refresh();};
$('exclude').onclick=()=>{const t=active.cur;if(!t)return;pause();edit();t.skip=!t.skip;refresh();};
for(const key of ['red','green'])$(key).onclick=()=>{const t=active.cur;if(!t||t.red===(key==='red'))return;pause();edit();t.red=key==='red';refresh();};
function waitFor(el,event,fn){
 return new Promise((res,rej)=>{
   const cleanup=()=>{el.removeEventListener(event,done);el.removeEventListener('error',bad);clearTimeout(timer);};
   const done=()=>{cleanup();res();},bad=()=>{cleanup();rej(Error('Cannot read the file. Try a JPEG, PNG, WebP or a browser-playable MP4.'));};
   const timer=setTimeout(bad,60000);
   el.addEventListener(event,done);el.addEventListener('error',bad);
   try{fn();}catch{bad();}
 });
}
async function seek(el,s){
 const t=Math.max(0,Math.min(s+.001,el.duration-.001));
 if(!el.seeking&&Math.abs(el.currentTime-t)<.0015&&el.readyState>=2)return;
 await waitFor(el,'seeked',()=>{el.currentTime=t;});
}
async function seekReview(i){
 const a=active,id=++request;
 if(!a.ready||a.mode!=='video'||busy)return;
 i=clamp(i,0,a.times.length-1);
 try{
  await seek(a.source,a.times[i]);
  if(active!==a||id!==request||busy)return;
  a.frame=i;a.ctx.drawImage(a.source,0,0,a.w,a.h);
  if(!a.cur||!a.cur.points.some(p=>p.t===a.times[i]))a.cur=displayRows(a)[0]?.t||a.cur;
  refresh();
 }catch(e){if(active===a&&id===request){pause();warn(e.message);}}
}
$('time').oninput=e=>{pause();seekReview(Number(e.target.value));};
$('play').onclick=async()=>{
 if(playing){pause();return;}
 const a=active;playing=true;put('play','Pause');adding=false;
 async function advance(i){
  if(!playing||a!==active)return;
  await seekReview(i);
  if(!playing||a!==active)return;
  if(i>=a.times.length-1){pause();return;}
  timer=setTimeout(()=>advance(i+1),1000/a.fps);
 }
 advance(a.frame===a.times.length-1?0:a.frame+1);
};
async function gpuRequest(path,body){
 const response=await fetch(endpoint+path,{method:'POST',redirect:'error',credentials:'omit',
   headers:{'Content-Type':path==='/ready'?'text/plain':'image/jpeg','X-BloomPass':key},body,cache:'no-store',signal:AbortSignal.timeout(path==='/ready'?30000:120000)});
 if(!response.ok)throw Error('Session expired');
 return response.json();
}
async function verifyGPU(){
 busy=true;refresh();put('waiting','Checking the GPU connection…');show('stop',false);
 try{
  const state=await gpuRequest('/ready','');
  if(state.engine!=='sam3')throw Error('GPU unavailable');
  busy=false;refresh();
 }catch{
  show('wait',false);put('method','GPU offline');put('none','Waiting for the Windows companion.');
  warn('Could not connect to SAM 3. Open the local address printed in the launcher, or open the browser version in a new tab for a color and shape estimate.');
  $('sam').disabled=false;
 }
}
let worker=null;
function fastEstimate(a){
 const pixels=a.ctx.getImageData(0,0,a.w,a.h).data;
 if(typeof Worker==='undefined'||location.protocol==='file:')return suggest(pixels,a.w,a.h);
 try{worker ||= new Worker('./detector.js');}
 catch{return suggest(pixels,a.w,a.h);}
 return new Promise((resolve,reject)=>{
   worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.boxes);
   worker.onerror=()=>{worker.terminate();worker=null;resolve(suggest(a.ctx.getImageData(0,0,a.w,a.h).data,a.w,a.h));};
   worker.postMessage({pixels,width:a.w,height:a.h},[pixels.buffer]);
 });
}
async function detect(a){
 if(!gpu)return fastEstimate(a);
 const blob=await new Promise(resolve=>a.raw.toBlob(resolve,'image/jpeg',.96));
 if(!blob)throw Error('The browser could not encode this frame.');
 let result;
 try{result=await gpuRequest('/analyze',blob);}
 catch{throw Error('Cannot reach SAM 3. Keep the launcher open and use the local link it prints if needed.');}
 if(result?.error)throw Error(result.error);
 if(result.width!==a.w||result.height!==a.h||!Array.isArray(result.fruits))throw Error('Unexpected result from the GPU.');
 return result.fruits;
}
function photoRows(a){
 a.records=rowsFor(a.boxes.filter(p=>p.score>=a.cut).map(p=>({points:[{...p,t:0}]})));
 a.cur=a.records[0]||null;a.history=[];a.visible=true;resetView(a);
}
function release(a){if(a.url)URL.revokeObjectURL(a.url);if(a.mode==='video'&&a.source){a.source.pause();a.source.removeAttribute('src');a.source.load();}}
const elapsed=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function preview(a,boxes,ids){
 show('scene',true);
 const W=scene.clientWidth||a.w,H=scene.clientHeight||a.h,d=Math.min(2,window.devicePixelRatio||1);
 const {k,x,y}=view(a,W,H);
 scene.width=Math.round(W*d);scene.height=Math.round(H*d);
 const c=scene.getContext('2d');c.scale(d,d);c.drawImage(a.raw,x,y,a.w*k,a.h*k);
 for(const box of boxes){
  const left=x+k*(box.x-box.w/2),top=y+k*(box.y-box.h/2);
  const color=box.red?'#ff785d':'#bafa78';
  c.lineWidth=3.8;c.strokeStyle='#16281cbd';c.strokeRect(left,top,k*box.w,k*box.h);
  c.lineWidth=2;c.strokeStyle=color;c.strokeRect(left,top,k*box.w,k*box.h);
  if(box.id){
   const t=Math.max(0,top-17);c.font='bold 12px system-ui';c.fillStyle=color;
   c.fillRect(left,t,c.measureText(String(box.id)).width+8,17);
   c.fillStyle='#153929';c.fillText(String(box.id),left+4,t+13);
  }
 }
 if(ids){
  put('allN',ids.total);put('greenN',ids.green);put('redN',ids.red);put('unit','tracked so far');
  $('greenBar').style.width=(ids.green/Math.max(1,ids.total)*100)+'%';
  $('redBar').style.width=(ids.red/Math.max(1,ids.total)*100)+'%';
 }
}
async function runExample(){
 if(busy)return;
 const v=video();
 try{
  const url=v?'sample.mp4':'sample.jpg';
  const response=await fetch('./'+url);
  if(!response.ok)throw Error('Missing sample');
  if(v!==video()||busy)return;
  openFile(new File([await response.blob()],url,{type:v?'video/mp4':'image/jpeg'}));
 }catch{warn('The sample is unavailable. Choose a local file to start.');}
}
async function start(file,cut=active.cut,fps=active.fps){
 if(busy)return;
 const old=active,v=video();
 const a=empty(old.mode);Object.assign(a,{cut,fps,file,name:file.name,url:URL.createObjectURL(file)});
 a.source=v?document.createElement('video'):new Image();
 busy=true;pause();++request;adding=false;stopped=false;warn('');drag=null;
 $('stage').classList.add('busy');$('stop').disabled=false;put('stop','Cancel');
 put('waiting',v?'Reading the first frame…':'Opening photo…');$('progress').removeAttribute('value');refresh();
 put('filename',a.name);put('resolution',(file.size/1048576).toFixed(1)+' MB');
 put('tip',v?'Your video stays on this device. You can stop and review a partial count.':'Review the numbered boxes once the count is ready.');
 for(const id of ['allN','greenN','redN'])put(id,'—');
 for(const id of ['greenBar','redBar'])$(id).style.width='0%';
 try{
  const el=a.source;
  if(v){
   el.playsInline=true;el.muted=true;el.preload='auto';
   await waitFor(el,'loadeddata',()=>{el.src=a.url;el.load();});
   if(!Number.isFinite(el.duration)||el.duration<=1/fps)throw Error('Choose a video longer than '+(1/fps)+' seconds.');
  }else await waitFor(el,'load',()=>{el.src=a.url;});
  if(stopped){release(a);return;}
  const W=v?el.videoWidth:el.naturalWidth,H=v?el.videoHeight:el.naturalHeight;
  const scale=Math.min(1,(gpu?2048:v?820:1152)/Math.max(W,H));
  a.w=Math.round(W*scale);a.h=Math.round(H*scale);
  if(Math.min(a.w,a.h)<50)throw Error('Choose a larger image or video.');
  a.raw=document.createElement('canvas');a.raw.width=a.w;a.raw.height=a.h;
  a.ctx=a.raw.getContext('2d',{willReadFrequently:true});
  const num=v?Math.ceil(el.duration*fps-1e-6):1;
  const tracker=v?new Tracker(a.w,a.h,'v',2,.16):null;
  if(v)tracker.guardEdges=!gpu;
  if(v)tracker.pendingGap=Math.max(.42,1/fps+.01);
  let warnings=0,interruption='',redCount=0;
  const redIds=new Set();
  a.ctx.drawImage(el,0,0,a.w,a.h);preview(a,[]);
  put('waiting',v?'Counting the first frame…':'Finding tomatoes…');
  put('resolution',a.w+' × '+a.h+' px');
  await new Promise(r=>setTimeout(r,20));
  for(let i=0;i<num&&!stopped;i++){
   try{
    if(i>0){await seek(el,i/fps);if(stopped)break;a.ctx.drawImage(el,0,0,a.w,a.h);}
    const boxes=await detect(a);
    if(v){
     const motion=tracker.step(a.ctx.getImageData(0,0,a.w,a.h).data,boxes.filter(p=>p.score>=cut),i/fps);
     if(motion.bad)warnings++;
     const overlay=[];
     for(const tr of tracker.live){
      if(!tr.matched)continue;
      const p=tr.points.at(-1),id=tr.item?.id;
      if(id&&!redIds.has(id)&&tr.points.some(q=>q.red)){redIds.add(id);redCount++;}
      overlay.push({...p,id,red:id?redIds.has(id):p.red});
     }
     const n=tracker.rows.length;
     preview(a,overlay,{total:n,red:redCount,green:n-redCount});
     put('waiting',elapsed(i/fps)+' / '+elapsed(el.duration)+'   ·   '+(i+1)+' of '+num+' frames');
     $('progress').value=(i+1)/num;
     if(i>=1&&!stopped)put('stop','Stop and review');
    }else{a.boxes=boxes;photoRows(a);}
    a.times.push(i/fps);
   }catch(error){
    if(!v||a.times.length<2)throw error;
    interruption=error.message||'Processing interrupted.';break;
   }
  }
  if(v){
   if(a.times.length<2){release(a);warn('Scan canceled. Two frames are needed to confirm an ID.');return;}
   a.partial=a.times.length<num;
   a.records=rowsFor(tracker.rows);
   const density=new Uint32Array(a.times.length);
   for(const t of a.records)for(const p of t.points)density[Math.round(p.t*fps)]++;
   a.frame=density.reduce((j,d,i)=>d>density[j]?i:j,0);
   try{await seek(el,a.times[a.frame]);a.ctx.drawImage(el,0,0,a.w,a.h);}
   catch{a.frame=a.times.length-1;interruption+=' The player could not seek to the best frame.';}
   a.cur=displayRows(a)[0]?.t||null;
   a.warning=[a.partial?'Partial clip through '+a.times.at(-1).toFixed(1)+' s.':'',interruption,warnings?'Camera movement was uncertain in '+warnings+' frames. Check for repeated IDs.':''].filter(Boolean).join(' ');
  }
  a.ready=true;release(old);pages[a.mode]=active=a;warn(a.warning);
 }catch(e){release(a);warn(e.message||'Cannot complete this count. Choose another file.');}
 finally{busy=false;$('stage').classList.remove('busy');refresh();}
}
$('stop').onclick=()=>{stopped=true;$('stop').disabled=true;put('stop','Stopping…');};
$('settings').onclick=()=>{
 show('rateLine',video());$('rate').value=String(active.fps);
 $('cutoff').value=active.cut;put('cutValue',active.cut.toFixed(2));
 put('cutNote',video()?'Changing the settings reprocesses the video and clears edits.':'A new cutoff uses the same detections and resets your edits.');
 dialog('filter','Detection settings');
};
$('cutoff').oninput=e=>put('cutValue',Number(e.target.value).toFixed(2));
$('defaults').onclick=()=>{$('rate').value='5';$('cutoff').value=defaultCut;put('cutValue',defaultCut.toFixed(2));};
$('apply').onclick=()=>{
 const value=Number($('cutoff').value),rate=Number($('rate').value)||5;dlg.close();if(value===active.cut&&rate===active.fps)return;
 confirmChange('New settings recalculate the count.',()=>{
  if(video()&&active.ready)start(active.file,value,rate);
  else{active.fps=rate;active.cut=value;if(active.ready)photoRows(active);adding=false;refresh();}
 });
};
function pickFile(){if(!busy){$('picker').value='';$('picker').click();}}
function openFile(file){
 if(busy||!file)return;
 if(!(video()?file.type.startsWith('video/')||/\.(mp4|mov|webm)$/i.test(file.name):file.type.startsWith('image/')||/\.(jpg|jpeg|png|webp)$/i.test(file.name))){
   warn('Choose '+(video()?'a video':'an image')+' for this tab.');return;
 }
 confirmChange('Opening another file clears the current review.',()=>start(file));
}

$('choose').onclick=$('browse').onclick=pickFile;
$('picker').onchange=e=>openFile(e.target.files[0]);
$('stage').ondragover=e=>{e.preventDefault();$('stage').classList.add('drag');};
$('stage').ondragleave=()=>$('stage').classList.remove('drag');
$('stage').ondrop=e=>{e.preventDefault();$('stage').classList.remove('drag');openFile(e.dataTransfer.files[0]);};
for(const m of ['image','video'])$(m+'Tab').onclick=()=>{
 if(busy)return;pause();++request;active=pages[m];warn(active.warning);adding=false;refresh();
};
window.addEventListener('resize',draw);
if(typeof ResizeObserver!=='undefined'){
 new ResizeObserver(()=>{draw();}).observe(root);
}
refresh();
if(gpu)verifyGPU();
})();

