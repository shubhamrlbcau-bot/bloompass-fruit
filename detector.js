// Color and shape proposals for a fast first pass. SAM 3 uses a separate path.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const rays=Array.from({length:24},(_,j)=>[Math.cos(j*Math.PI/12),Math.sin(j*Math.PI/12)]);
function redPatch(data,w,h,x,y,r){
 const x0=Math.max(0,Math.floor(x-r)),y0=Math.max(0,Math.floor(y-r)),x1=Math.min(w,Math.ceil(x+r)),y1=Math.min(h,Math.ceil(y+r));
 const bw=x1-x0,bh=y1-y0,arr=new Uint8Array(bw*bh);
 let area=0,peak=0;
 for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
  if((i-x)**2+(j-y)**2>r*r)continue;
  const k=4*(j*w+i),R=data[k],G=data[k+1],B=data[k+2],spread=R-Math.min(G,B);
  area++;
  if(R>=60&&spread>=.23*R&&R>=G&&R>=B&&Math.abs(G-B)<=.42*spread)arr[(j-y0)*bw+i-x0]=1;
 }
 const queue=[];
 for(let k=0;k<arr.length;k++)if(arr[k]){
   let size=0;arr[k]=0;queue.push(k);
   while(queue.length){
    const p=queue.pop(),i=p%bw,j=Math.floor(p/bw);size++;
    for(let a=Math.max(0,j-1);a<=Math.min(bh-1,j+1);a++)for(let b=Math.max(0,i-1);b<=Math.min(bw-1,i+1);b++){
     const ix=a*bw+b;if(arr[ix]){arr[ix]=0;queue.push(ix);}
    }
   }
   peak=Math.max(peak,size);
 }
 return peak>=4?peak/Math.max(1,area):0;
}
function suggest(data,w,h){
 const n=w*h, skin=new Float32Array(n),light=new Uint8Array(n),rough=new Float32Array(n);
 for(let k=0,i=0;k<n;k++,i+=4){
  const R=data[i],G=data[i+1],B=data[i+2];
  light[k]=(R+2*G+B)>>2;
  const green=clamp((R-B-6)/38)*clamp((G-B-10)/35)*clamp((R-.49*G-6)/42)*clamp((G-R+16)/18)*clamp((.65*G+14+clamp((210-G)/30)*26-(G-B))/41)*clamp((R-.52*G-14)/37);
  const red=clamp((R-G-15)/38)*clamp((R-B-22)/38);
  // Include yellow and orange intermediate hues while scoring shape.
  // Decide green or red separately, after finding a whole fruit.
  const turning=clamp((R-130)/45)*clamp((R-G+19)/20)*clamp((R-B-36)/43)*clamp((G-B-6)/30);
  skin[k]=Math.max(green,turning,red)*clamp((Math.max(R,G)-68)/55);
 }
 for(let k=w+1;k<n-w-1;k++)rough[k]=Math.min(1,(Math.abs(light[k-1]-light[k+1])+Math.abs(light[k-w]-light[k+w]))/45);
 const candidates=[],dim=Math.min(w,h);
 function score(x,y,r){
   let coverage=0,texture=0,total=0,contrast=0,contour=0,inner=0;
   for(const [dx,dy] of rays){
    const i=Math.round(x+.58*r*dx)+w*Math.round(y+.58*r*dy);
    const j=Math.round(x+.82*r*dx)+w*Math.round(y+.82*r*dy);
    const z=Math.round(x+.30*r*dx)+w*Math.round(y+.30*r*dy);
    const u=Math.round(x+1.18*r*dx),v=Math.round(y+1.18*r*dy);
    coverage+=.5*skin[i]+.3*skin[j]+.2*skin[z];
    texture+=.5*rough[i]+.25*rough[j]+.25*rough[z];
    inner+=skin[i]*(1-rough[i]);
    if(u<0||v<0||u>=w||v>=h)continue;
    const k=u+w*v;
    const edge=clamp(.7*(skin[j]-skin[k])+.72*Math.abs(light[j]-light[k])/70);
    contour+=edge;
    contrast+=clamp(skin[i]-skin[k]);
    total++;
   }
   if(total<12||coverage<10)return 0;
   return coverage/24*.35 + inner/24*.16 + (1-texture/24)*.13 + contour/total*.23 + contrast/total*.13 - .14*clamp((.035*dim-r)/(.02*dim));
 }
 for(let r=Math.max(7,dim*.017);r<dim*.27;r*=1.23){
   const step=Math.max(3,Math.round(.31*r)),pad=Math.ceil(.83*r);
   for(let y=pad;y<h-pad;y+=step)for(let x=pad;x<w-pad;x+=step){
    const k=y*w+x,d=Math.floor(r*.48);
    if(skin[k]+skin[k+d]+skin[k-d]+skin[k+d*w]+skin[k-d*w]<2.6)continue;
    const q=score(x,y,r);if(q>.50)candidates.push({x,y,r,q});
   }
 }
 candidates.sort((a,b)=>b.q-a.q);
 const peaks=[];
 for(let p of candidates){
   if(peaks.length>=320)break;
   if(peaks.some(a=>Math.hypot(p.x-a.x,p.y-a.y)<.70*Math.max(p.r,a.r)))continue;
   for(const fract of [.13,.06]){
     let best=p;
     for(const di of [-1,0,1])for(const dj of [-1,0,1])for(const dr of [-1,0,1]){
       const x=Math.round(p.x+p.r*fract*di),y=Math.round(p.y+p.r*fract*dj),r=p.r*(1+dr*fract);
       if(Math.min(x,w-1-x,y,h-1-y)<r*.83)continue;
       const q=score(x,y,r);if(q>best.q)best={x,y,r,q};
     }
     p=best;
   }
   peaks.push(p);
 }
 const keep=[];
 for(const p of peaks.sort((a,b)=>b.q-a.q)){
   const {x,y,r,q}=p;
   if(q<.56)continue;
   if(keep.some(a=>Math.hypot(x-a.x,y-a.y)<Math.max(r,a.w/2)+.36*Math.min(r,a.w/2)))continue;
   let count=0,chroma=0,texture=0;
   const a=r*.72,step=Math.max(1,Math.round(r/14));
   for(let j=-Math.floor(a);j<=a;j+=step)for(let i=-Math.floor(a);i<=a;i+=step){
      if(i*i+j*j>a*a)continue;
      const k=(y+j)*w+x+i;
      texture+=rough[k];chroma+=Math.max(0,data[4*k+1]-data[4*k+2]);count++;
   }
   const adjusted=q-.18*clamp((chroma/count-105)/30)-.2*clamp((texture/count-.31)/.4);
   // Require broad white mulch as well as orange. A warm neighbor alone
   // often means two ripe fruit overlap in a cluster.
   // Look outside the proposed circle for continuing paint or white mulch.
   let orange=0,white=0,sampled=0;
   for(const [dx,dy] of rays)for(const factor of [1.2,1.6,2,2.6]){
     const u=Math.round(x+factor*r*dx),v=Math.round(y+factor*r*dy);
     if(u<0||v<0||u>=w||v>=h)continue;
     const p=4*(v*w+u),R=data[p],G=data[p+1],B=data[p+2];sampled++;
     if(R>205&&R-B>75&&G-B>23&&R-G>10)orange++;
     if(Math.min(R,G,B)>215&&Math.max(R,G,B)-Math.min(R,G,B)<34)white++;
   }
   if(orange>=.045*sampled){
     let mulch=white,total=sampled;
     for(const [dx,dy] of rays)for(const scale of [3.2,4,5,6,7,8,9,10]){
       const u=Math.round(x+scale*r*dx),v=Math.round(y+scale*r*dy);
       if(u<0||v<0||u>=w||v>=h)continue;
       const p=4*(v*w+u);
       if(Math.min(data[p],data[p+1],data[p+2])>229)mulch++;
       total++;
     }
     if(mulch>.125*total)continue;
   }
   const patch=redPatch(data,w,h,x,y,r*.93);
   const bw=2*Math.min(r,x,w-x),bh=2*Math.min(r,y,h-y);
   keep.push({x,y,w:bw,h:bh,score:adjusted,red:patch>=.01,patch});
 }
 return keep.filter(p=>p.score>=.56).sort((a,b)=>b.score-a.score);
}
if (typeof module!=='undefined') module.exports={suggest,redPatch};
if(typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope){
 self.onmessage=({data:{pixels,width,height}})=>{
  try {self.postMessage({boxes:suggest(pixels,width,height)});}
  catch(e){self.postMessage({error:'Could not analyze that frame.'});}
 };
}
