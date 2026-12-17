/* Shared, side-effect-free collection rules. */
(function(root){
  'use strict';
  const demos=[
    {kind:'demo',id:'oil-blood-concrete',title:'Oil, Blood & Concrete',artist:'No Clearance',duration:237.24,art:0},
    {kind:'demo',id:'no-clearance-dead-asphalt',title:'No Clearance (Dead Asphalt)',artist:'No Clearance',duration:208.44,art:1},
    {kind:'demo',id:'dead-pulse-no-clearance',title:'Dead Pulse (No Clearance)',artist:'No Clearance',duration:172.826083,art:2}
  ];
  // Keep existing favourites, history and playlists when replacing the demo catalogue.
  const legacyDemoIDs=new Map([
    ['midnight','oil-blood-concrete'],['ocean','no-clearance-dead-asphalt'],['mirage','dead-pulse-no-clearance']
  ]);
  const clamp=(n,lo=0,hi=1)=>Number.isFinite(+n)?Math.max(lo,Math.min(hi,+n)):lo;
  const validID=x=>typeof x==='string' && /^[a-zA-Z0-9_-]{11}$/.test(x);
  function youtube(value){
    const s=String(value||'').trim();
    if(validID(s))return s;
    let u;try{u=new URL(/^(?:https?:)?\/\//i.test(s)?s:'https://'+s)}catch{return null}
    if (!/^https?:$/.test(u.protocol)||u.username||u.password||u.port) return null;
    const host=u.hostname.toLowerCase(),parts=u.pathname.split('/').filter(Boolean);
    let id;
    if (['www.youtu.be','youtu.be'].includes(host)) id=parts[0];
    else if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','www.youtube-nocookie.com'].includes(host)){
      if (parts[0]==='watch') id=u.searchParams.get('v');
      else if (['shorts','live','embed'].includes(parts[0])) id=parts[1];
    }
    return validID(id)?id:null;
  }
  function clean(x,n=130){return String(x||'').replace(/[\x00-\x1f]/g,' ').slice(0,n).trim()}
  function nameOK(value){
    return typeof value==='string' && value.trim()!=='' && !/[\x00-\x1f]/.test(value)
      && !['__proto__','constructor','prototype'].includes(value) && new TextEncoder().encode(value).length<=30;
  }
  function track(t,local=false){
    if (!t || typeof t!=='object') return null;
    if(t.kind==='demo' && local) return demos.find(d=>d.id===(legacyDemoIDs.get(t.id)||t.id))||null;
    if(t.kind==='youtube' && validID(t.videoId))return {kind:'youtube',videoId:t.videoId,title:clean(t.title)||'YouTube'};
    if(t.kind==='local' && typeof t.id==='string' && t.id && t.id.length<=75)return {kind:'local',id:t.id,title:clean(t.title)||t.id,artist:clean(t.artist)};
    return null;
  }
  const key=t=>t?t.kind+':'+(t.videoId||t.id||''):'';
  const equal=(a,b)=>a.length===b.length && a.every((t,i)=>key(t)===key(b[i]));
  function collection(c,local=false) {
    const cleanList=(l,n=100)=>Array.isArray(l)?l.slice(0,n).map(t=>track(t,local)).filter(Boolean):[];
    const lists=[];
    for(const entry of Array.isArray(c?.playlists)?c.playlists:[]) {
      if(!entry || typeof entry.name!=='string' || !Array.isArray(entry.tracks))continue;
      const tracks=cleanList(entry.tracks);
      const blocked=!!entry.blocked || entry.tracks.length!==tracks.length || !nameOK(entry.name);
      lists.push({name:entry.name,tracks,blocked});
    }
    return {builtin:local?demos:cleanList(c?.builtin),saved:cleanList(c?.saved,200),recent:cleanList(c?.recent,30),playlists:lists};
  }
  const display=t=>t?.kind==='youtube' && (!t.title||t.title==='YouTube')?'youtu.be/'+t.videoId:(t?.title||'Ready to play');
  const subtitle=t=>t?.artist||({youtube:'YouTube',local:'Built-in track',stream:'Live radio',demo:'NC Audio'}[t?.kind]||'Choose a song from your library');
  const clock=s=>Number.isFinite(s)&&s>=0?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'–:––';
  const esc=s=>String(s??'').replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[x]));
  root.NCA={demos,clamp,validID,youtube,clean,nameOK,track,key,equal,collection,display,subtitle,clock,esc};
})(globalThis);

