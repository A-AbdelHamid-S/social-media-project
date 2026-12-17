const config={facebook:{start:0,end:5.85,crop:[120,760,840,400],shift:-25},tiktok:{start:3.8,end:7.05,crop:[100,720,840,400],shift:35},youtube:{start:0,end:6.4,crop:[120,760,840,400],shift:0}};
const x=document.querySelector('canvas').getContext('2d'),v=document.querySelector('video'),stage=document.querySelector('.stage'),status=document.querySelector('.status'),layer=document.createElement('canvas');layer.width=840;layer.height=400;const lx=layer.getContext('2d',{willReadFrequently:true});
const isArab=decodeURIComponent(location.pathname).includes('Arab Vibe Coders');const handle=isArab?'@arabvibecoders':'@meowmemesrepublic';let platform='facebook',ready=false,renderId=0;const logo=new Image();logo.src='../watermark.png';
function draw(){
 x.fillStyle='#070a10';x.fillRect(0,0,1080,1920);const g=x.createRadialGradient(540,720,30,540,720,650);g.addColorStop(0,'#15243b');g.addColorStop(1,'#070a10');x.fillStyle=g;x.fillRect(0,0,1080,1920);
 if(logo.complete&&logo.naturalWidth){for(let i=0;i<(isArab?5:1);i++)x.drawImage(logo,375,400,330,330)}
 x.textAlign='center';x.textBaseline='middle';x.fillStyle='#f7f9fc';x.font='600 46px Arial';x.fillText(handle,540,805);
 if(!ready||v.readyState<2)return;
 lx.clearRect(0,0,840,400);lx.drawImage(v,...config[platform].crop,0,0,840,400);let f=lx.getImageData(0,0,840,400),d=f.data;
 for(let i=0;i<d.length;i+=4){let r=d[i],green=d[i+1],b=d[i+2];if(platform!=='youtube'){let excess=green-Math.max(r,b);if(excess>45&&green>80)d[i+3]=0;else if(excess>15&&green>80){d[i+3]=Math.round(255*(45-excess)/30);d[i+1]=Math.min(green,Math.max(r,b)+20)}}else{let px=(i/4)%840,py=Math.floor(i/4/840),cy=197,radius=72,inside=py>=125&&py<=269&&px>=45&&px<=795&&(px>=117&&px<=723||((px<117?(px-117)**2:(px-723)**2)+(py-cy)**2<=radius**2));if(!inside&&Math.max(r,green,b)<75)d[i+3]=0}}
 lx.putImageData(f,0,0);x.save();x.translate(540+config[platform].shift*.8,1000);x.scale(.8,.8);x.drawImage(layer,-420,-200);x.restore();
}
function loop(){draw();if(!v.paused&&v.currentTime<config[platform].end)renderId=requestAnimationFrame(loop);else if(!v.paused){v.pause();status.textContent='Finished. Press Play to replay.'}}
async function select(p){cancelAnimationFrame(renderId);v.pause();ready=false;platform=p;document.querySelectorAll('[data-platform]').forEach(b=>b.classList.toggle('active',b.dataset.platform===p));status.className='status';status.textContent='Loading '+p+'…';v.src=p+'.mp4';try{await new Promise((resolve,reject)=>{v.onloadeddata=resolve;v.onerror=()=>reject(Error('Could not load the source video.'))});v.currentTime=config[p].start;await new Promise(resolve=>v.onseeked=resolve);ready=true;draw();status.textContent='Ready. Press Play to start.'}catch(e){status.className='status error';status.textContent=e.message+' Open this page using the local server described in README.md.'}}
document.querySelectorAll('[data-platform]').forEach(b=>b.onclick=()=>select(b.dataset.platform));
document.querySelector('#play').onclick=async()=>{if(!ready)return;cancelAnimationFrame(renderId);v.pause();v.currentTime=config[platform].start;await new Promise(r=>v.onseeked=r);try{await v.play();status.textContent='Playing';loop()}catch(e){status.className='status error';status.textContent='Playback failed: '+e.message}};
stage.onclick=()=>document.querySelector('#play').click();document.addEventListener('keydown',e=>{if(e.code==='Space'&&document.fullscreenElement===stage){e.preventDefault();document.querySelector('#play').click()}});document.querySelector('#full').onclick=()=>stage.requestFullscreen();logo.onload=draw;select('facebook');

