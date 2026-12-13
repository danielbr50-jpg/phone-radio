(() => {
  'use strict';
  const {demos,clamp,youtube,clean,nameOK,track,key,equal,collection,display,subtitle,clock,esc} = NCA;
  const $=id=>document.getElementById(id);
  const icon=n=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+(ncIcons[n]||ncIcons.Music2)+'</svg>';
  const svg=(el,n)=>{if(el.dataset.ico!==n){el.innerHTML=icon(n);el.dataset.ico=n}};
  const label=(el,s)=>{el.title=s;el.setAttribute('aria-label',s)};
  document.querySelectorAll('[data-icon]').forEach(x=>x.outerHTML=icon(x.dataset.icon));
  const read=(k,f)=>{try{return JSON.parse(localStorage.getItem('nc.audio.'+k))??f}catch{return f}};
  const write=(k,x)=>{try{localStorage.setItem('nc.audio.'+k,JSON.stringify(x));return true}catch{return false}};
  const prefs=read('prefs',{theme:'dark',accent:'#808080',intensity:0,volume:.65,bass:.6});
  const audio=$('audio'), sheet=$('sheet'), modal=$('modal');
  let device=collection(read('device',{playlists:[{name:'Night Series',tracks:demos}]}),true);
  let page='player',section='builtin',opened=null,library=device,playingList=demos.slice(),selected=0;
  let state={track:demos[0],paused:true,idx:1,len:3,shuffle:false,rep:'all',position:0,duration:demos[0].duration,volume:prefs.volume,bass:prefs.bass};
  let link=null,live=false,libraryReady=false,attempt=0,installPrompt=null,context,filter,gain,source;
  let savedLink=read('pairing',null),reconnecting=false,networkReady=false,scanner=null;
  if(!NCWire.sessionValid(savedLink)){savedLink=null;try{localStorage.removeItem('nc.audio.pairing')}catch{}}
  let waveKey=null,mutedFrom=.65,dragging=false,anchored=performance.now(),pending=null;
  const hold={volume:0,bass:0,seek:0};
  const media=s=>window.NCInline?.[s]||'./assets/'+s;
  function notify(s) {
    if(sheet.open){const node=$('modalError');if(node){node.textContent=s;return}}
    clearTimeout(notify.timeout);$('toast').hidden=false;$('toast').textContent=s;
    notify.timeout=setTimeout(()=>$('toast').hidden=true,3400);
  }
  function dialog(title,content) {
    stopScanner();
    $('toast').hidden=true;
    modal.innerHTML='<div class="head"><h2 id="modalHeading">'+esc(title)+'</h2><button class="plain" id="cancel" aria-label="Close">'+icon('X')+'</button></div>'+content+'<div role="status" id="modalError" class="error"></div>';
    $('cancel').onclick=()=>sheet.close();
    if(!sheet.open)sheet.showModal();
    sheet.scrollTop=0;
    (modal.querySelector('[autofocus]')||$('cancel')).focus({preventScroll:true});
  }
  sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close()});
  sheet.addEventListener('close',()=>stopScanner());
  const choice=(id,ic,title,cls='')=>'<button type="button" class="choice '+cls+'" id="'+id+'">'+icon(ic)+esc(title)+'</button>';
  function confirmAction(title,text,button,action){
    dialog(title,'<p>'+esc(text)+'</p><div class="dialogActions"><button class="secondary" id="cancel2">Cancel</button><button class="chrome" id="yes">'+esc(button)+'</button></div>');
    $('cancel2').onclick=()=>sheet.close();$('yes').onclick=()=>{sheet.close();action()};
  }
  function applyTheme(){
    const root=document.documentElement;
    const isLight=prefs.theme==='light';root.dataset.theme=isLight?'light':'dark';
    const color=/^#[0-9a-f]{6}$/i.test(prefs.accent)?prefs.accent:'#808080',i=clamp(prefs.intensity,0,100);
    document.querySelector('meta[name=theme-color]').content=isLight?'#e5e5e5':'#151515';
    root.style.setProperty('--tint','color-mix(in srgb,'+color+' '+i*.55+'%,transparent)');
    root.style.setProperty('--active','color-mix(in srgb,'+color+' '+i*.85+'%,var(--ink))');
    if(i)root.style.setProperty('--chrome','linear-gradient(174deg,#fff,color-mix(in srgb,#e6e6e6,'+color+' '+i/2+'%) 35%,#bdbdbd 48%,color-mix(in srgb,#858585,'+color+' '+i/2+'%) 50%,#f4f4f4)');
    else root.style.removeProperty('--chrome');
    svg($('theme'),isLight?'Moon':'Sun');write('prefs',prefs);
  }
  applyTheme();
  $('theme').onclick=()=>{prefs.theme=prefs.theme==='light'?'dark':'light';applyTheme()};
  $('appearance').onclick=()=>{
    dialog('Appearance','<label class="setting">Accent colour<input type="color" id="accent"></label><label class="setting">Intensity<input type="range" id="intensity" min="0" max="100"><output id="percentage"></output></label><button class="secondary" id="restore">Restore Chrome</button>');
    const sync=()=>{$('accent').value=prefs.accent;$('intensity').value=prefs.intensity;$('percentage').value=prefs.intensity+'%';$('intensity').style.setProperty('--p',prefs.intensity+'%');applyTheme()};
    $('accent').oninput=e=>{prefs.accent=e.target.value;if(!prefs.intensity)prefs.intensity=55;sync()};
    $('intensity').oninput=e=>{prefs.intensity=+e.target.value;sync()};
    $('restore').onclick=()=>{prefs.accent='#808080';prefs.intensity=0;sync()};sync();
  };
  function installState(){
    const installed=matchMedia('(display-mode:standalone)').matches||navigator.standalone===true;
    $('install').hidden=installed;$('footLogo').hidden=!installed;
  }
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;installState()});
  addEventListener('appinstalled',()=>{installPrompt=null;installState()});
  $('install').onclick=async()=>{
    if(installPrompt){const evt=installPrompt;installPrompt=null;await evt.prompt();return}
    dialog('Install NC Audio','<p>'+(location.protocol==='file:'?'Open the published HTTPS version on your phone to install the app.':'On iPhone, open this page in Safari, tap Share and select “Add to Home Screen”. On Android, open the Chrome menu and select “Install app” or “Add to Home screen”.')+'</p>');
  };
  installState();

  function artIndex(t){return t?.art??(t?.kind==='local'?Math.max(0,library.builtin.findIndex(x=>x.id===t.id))%3:1)}
  function thumb(t){return '<span class="art art'+artIndex(t)+'">'+(t?.kind==='youtube'?'<img loading="lazy" alt="" referrerpolicy="no-referrer" src="https://i.ytimg.com/vi/'+t.videoId+'/default.jpg">':'')+'</span>'}
  document.addEventListener('error',e=>{if(e.target.matches?.('.art img,.cover img'))e.target.hidden=true},true);
  function renderSong(){
    const t=state.track,now=key(t);
    if(waveKey!==now){
      waveKey=now;
      $('cover').className='cover art'+artIndex(t);
      $('cover').innerHTML=t?.kind==='youtube'?'<img alt="" referrerpolicy="no-referrer" src="https://i.ytimg.com/vi/'+t.videoId+'/hqdefault.jpg">':'';
      $('miniImg').innerHTML=thumb(t);
      const peaks=t?.kind==='demo'?ncPeaks[t.id]:null;
      $('wave').innerHTML=(peaks||Array(100).fill(20)).map(h=>'<b style="height:'+h+'%"></b>').join('');
    }
    $('title').textContent=display(t);$('cover').setAttribute('aria-label',display(t)+' artwork');
    $('artist').textContent=subtitle(t);$('miniTitle').textContent=display(t);
    $('kicker').textContent=t?(!state.paused?'NOW PLAYING':state.position>0?'PAUSED':'NOW PLAYING'):'STANDBY';
    $('source').textContent=live?(state.plate||'CAR AUDIO'):'DEMO';
    $('miniStatus').textContent=(live?state.plate||'Car':'Demo')+' · '+(!t?'Standby':state.paused?'Paused':'Playing');
    $('status').textContent=reconnecting?'RECONNECTING · '+(state.plate||'CAR AUDIO'):live?(state.controlReady===false?'PAIRED · MOVE CLOSER':'CONNECTED · '+(state.plate||'CAR AUDIO')):'DEMO MODE';
    $('connect').querySelector('span').textContent=reconnecting?'Reconnecting':live?(state.plate||'Linked'):'Pair car';
    label($('connect'),reconnecting?'Reconnecting to car':live?'Connected to '+state.plate:'Pair car');
    $('connect').classList.toggle('reconnecting',reconnecting);
    document.body.classList.toggle('live',live);document.body.classList.toggle('playing',!!t&&!state.paused);
    svg($('play'),t&&!state.paused?'Pause':'Play');label($('play'),t&&!state.paused?'Pause':'Play');
    $('shuffle').setAttribute('aria-pressed',String(!!state.shuffle));$('repeat').setAttribute('aria-pressed',String(state.rep!=='off'));
    svg($('repeat'),state.rep==='one'?'Repeat1':'Repeat');label($('repeat'),'Repeat '+state.rep);
    $('prev').disabled=$('next').disabled=!t||state.len<2;
    $('shuffle').disabled=$('repeat').disabled=!t;
    $('songMenu').disabled=!t;
    $('favorite').disabled=!t||(live&&t.kind!=='youtube');
    const saved=!!t&&library.saved.some(x=>key(x)===now);
    $('favorite').classList.toggle('saved',saved);$('favorite').setAttribute('aria-pressed',String(saved));
    label($('favorite'),saved?'Remove from saved':'Save track');
    const dsp=live&&state.controlReady===false?'Your car is out of reach. Move closer to control it. Pairing is kept.':live&&t?(state.dsp==='unavailable'?'Server audio unavailable. Bass and shake may be off.':state.dsp==='bypass'?'Volume only. The stream cannot be processed.':state.dsp==='loading'?'Waiting for the audio signal…':!state.subs?'No subwoofer fitted in this vehicle.':''):'';
    $('dsp').hidden=!dsp;$('dsp').textContent=dsp;
    $('volume').disabled=$('mute').disabled=live&&!t;
    for(const kind of ['volume','bass']) if(hold[kind]<performance.now()) drawLevel(kind,state[kind]);
    drawTime();
  }
  function drawTime(){
    if(dragging)return;
    const d=state.duration||0;
    if(!live && audio.currentSrc) state.position=audio.currentTime;
    const p=Math.max(0,state.position+(live&&state.track&&!state.paused?(performance.now()-anchored)/1000:0));
    const pos=d?Math.min(d,p):p;
    $('seek').disabled=!d;$('seek').max=d||1;$('seek').value=pos||0;
    $('duration').textContent=d?clock(d):state.track?.kind==='stream'?'LIVE':'–:––';
    paintProgress(pos);
  }
  function paintProgress(p) {
    $('position').textContent=clock(p);
    $('seek').setAttribute('aria-valuetext',clock(p)+' of '+$('duration').textContent);
    const bars=$('wave').children,at=state.duration?Math.floor(p/state.duration*bars.length):-1;
    if($('wave')._at===at&&$('wave')._key===waveKey)return;
    $('wave')._at=at;$('wave')._key=waveKey;
    for(let i=0;i<bars.length;i++){bars[i].classList.toggle('lit',i<=at);bars[i].classList.toggle('current',i===at)}
  }
  setInterval(()=>{if(!document.hidden&&page==='player')drawTime()},240);
  function drawLevel(k,v){
    const percent=Math.round(clamp(v)*100);
    $(k).value=percent;$(k).style.setProperty('--p',percent+'%');
    $(k==='bass'?'bNumber':'vNumber').value=percent+'%';
    if(k==='volume'){svg($('mute'),!percent?'VolumeX':percent<45?'Volume1':'Volume2');label($('mute'),percent?'Mute':'Unmute')}
  }
  function persist(){
    if(!write('device',device))notify('Local storage is unavailable. Changes last only in this tab.');
  }
  function demoLevels(){
    if(gain){
      gain.gain.setTargetAtTime(clamp(state.volume)*.78,context.currentTime,.015);
      filter.gain.setTargetAtTime((clamp(state.bass)-.5)*20,context.currentTime,.015);
    }else audio.volume=clamp(state.volume);
  }
  async function startDemo(){
    const t=state.track;
    if(t?.kind!=='demo'||live)return;
    try{
      const C=window.AudioContext||window.webkitAudioContext;
      if(!context && C){
        context=new C();filter=context.createBiquadFilter();filter.type='lowshelf';filter.frequency.value=126;
        gain=context.createGain();source=context.createMediaElementSource(audio);
        source.connect(filter).connect(gain).connect(context.destination);
      }
      if(context?.state==='suspended')context.resume().catch(()=>{});
      demoLevels();
      if(audio.dataset.id!==t.id){audio.src=media(t.id+'.mp3');audio.dataset.id=t.id}
      await audio.play();
      if(live||state.track!==t)return;
      device.recent=[t,...device.recent.filter(x=>key(x)!==key(t))].slice(0,30);persist();
      state.paused=false;renderSong();
    }catch(e){if(!live&&e.name!=='AbortError')notify('Could not start the demo. Check audio playback on this device.')}
  }
  function loadDemo(t,play=true) {
    audio.pause();audio.dataset.id=t.id;audio.src=media(t.id+'.mp3');
    Object.assign(state,{track:t,position:0,duration:t.duration,paused:true,idx:selected+1,len:playingList.length});
    renderSong();renderQueue();if(play)startDemo();
  }
  audio.onloadedmetadata=()=>{if(!live&&audio.dataset.id===state.track?.id&&Number.isFinite(audio.duration))state.duration=audio.duration};
  audio.onpause=()=>{if(!live&&audio.paused){state.paused=true;renderSong()}};
  audio.onended=()=>{if(!live)step(1,true)};
  function send(action,details={}){
    if(reconnecting||!networkReady&&live){notify('Reconnecting to your car. Please wait.');return false}
    if(live&&state.controlReady===false&&['play','pause','skip','stop','mode','seek','volume','bass'].includes(action)){
      notify('Move closer to the paired car. Your pairing is kept.');return false;
    }
    if(!live||!link?.send({type:'cmd',action,...details})){notify('Pair your car first.');return false}return true;
  }
  function play(list,i=0){
    if(!list?.[i])return;
    if(live){
      if(list.some(x=>x.kind==='demo'))return notify('Demo tracks play on this phone only.');
      if(list.length>100)return notify('Select a playlist with up to 100 tracks.');
      if(!send('play',{tracks:list,index:i+1}))return;
    }else if(list[i].kind!=='demo'){
      pairDialog('Pair your car to play YouTube links.');return;
    }
    selected=i;playingList=list.slice();
    if(!live){playingList=list.filter(x=>x.kind==='demo');selected=playingList.indexOf(list[i]);loadDemo(list[i])}
    go('player');
  }
  function step(dir,auto=false){
    if(live)return send('skip',{value:dir});
    const n=playingList.length;if(!n)return;
    if(auto&&state.rep==='one'){}else if(state.shuffle&&n>1)selected=(selected+1+Math.floor(Math.random()*(n-1)))%n;
    else if(selected+dir>=n&&state.rep==='off'){audio.pause();audio.currentTime=0;state.paused=true;renderSong();return}
    else selected=(selected+dir+n)%n;
    loadDemo(playingList[selected]);
  }
  $('play').onclick=()=>{if(!state.track){go('library');return}if(live)send('pause',{value:!state.paused});else if(audio.paused)startDemo();else audio.pause()};
  $('prev').onclick=()=>step(-1);$('next').onclick=()=>step(1);
  function mode(shuffle,rep){if(live)send('mode',{shuffle,rep});else{Object.assign(state,{shuffle,rep});renderSong();renderQueue()}}
  $('repeat').onclick=()=>mode(state.shuffle,({all:'one',one:'off',off:'all'})[state.rep]||'all');
  $('shuffle').onclick=()=>mode(!state.shuffle,state.rep);
  $('seek').oninput=e=>{dragging=true;paintProgress(+e.target.value)};
  $('seek').onchange=e=>{dragging=false;const p=clamp(+e.target.value,0,Math.max(0,state.duration-.2));if(live){hold.seek=performance.now()+850;send('seek',{value:p});state.position=p;anchored=performance.now()}else audio.currentTime=p;drawTime()};
  $('seek').onpointercancel=()=>{dragging=false;drawTime()};
  const sliders={};
  function level(kind,v,final){
    if(live&&!networkReady){notify('Reconnecting to your car. Please wait.');return}
    state[kind]=clamp(v);drawLevel(kind,v);
    if(!live){prefs[kind]=state[kind];demoLevels();if(final)write('prefs',prefs);return}
    hold[kind]=performance.now()+(kind==='bass'?1050:650);
    const now=performance.now(),s=sliders[kind]||(sliders[kind]={at:-1000,last:-1});
    if((now-s.at>(kind==='bass'?390:150)||final)&&s.last!==v){s.at=now;s.last=v;send(kind,{value:clamp(v)})}
    if(final)s.last=-1;
  }
  for(const kind of ['volume','bass']){
    $(kind).oninput=e=>level(kind,+e.target.value/100,false);
    $(kind).onchange=e=>level(kind,+e.target.value/100,true);
  }
  $('mute').onclick=()=>{if(state.volume>0){mutedFrom=state.volume;level('volume',0,true)}else level('volume',mutedFrom,true)};
  $('resetBass').onclick=()=>level('bass',.6,true);

  function go(tab) {
    page=tab;opened=null;$('search').value='';
    for(const id of ['player','library','playlists'])$(id).hidden=tab!==id;
    document.querySelectorAll('nav [data-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.tab===tab)));
    $('mini').hidden=tab==='player'||!state.track;
    renderPage();window.scrollTo(0,0);
  }
  document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>go(b.dataset.tab));
  $('mini').onclick=()=>go('player');
  function renderPage(){renderSong();if(page==='player')renderQueue();if(page==='playlists')renderLists();if(page==='library')renderLibrary()}
  function empty(ic,title,text=''){
    return '<div class="empty">'+icon(ic)+'<h3>'+esc(title)+'</h3>'+(text?'<p>'+esc(text)+'</p>':'')+'</div>';
  }
  const action=(a,ic,title,cls='')=>'<button class="plain '+cls+'" data-act="'+a+'" aria-label="'+esc(title)+'" title="'+esc(title)+'">'+icon(ic)+'</button>';
  function rows(container,tracks,onPlay,edit=null,offset=0){
    container.innerHTML=tracks.map((t,i)=>{
      const isCurrent=key(t)===key(state.track);
      let ctrl=edit?(action('up','ChevronUp','Move up')+action('down','ChevronDown','Move down')):'';
      if(!edit && t.duration)ctrl+='<span class="length">'+clock(t.duration)+'</span>';
      const text=display(t);
      return '<div class="row"><button class="main" data-act="play" aria-label="Play '+esc(text)+'"><span class="num">'+(isCurrent&&!state.paused?icon('AudioLines'):String(i+1+offset).padStart(2,'0'))+'</span>'+thumb(t)+'<span class="textBlock"><strong>'+esc(text)+'</strong><small>'+esc(subtitle(t))+'</small></span></button>'+ctrl+action('more','Ellipsis','Options for '+text)+'</div>';
    }).join('');
    for (const [i,row] of Array.from(container.children).entries()){
      const t=tracks[i];row.querySelector('[data-act=play]').onclick=()=>onPlay(i);
      row.querySelector('[data-act=more]').onclick=()=>trackOptions(t,edit,i);
      if(edit)for(const d of [-1,1]){
        const b=row.querySelector(d===1?'[data-act=down]':'[data-act=up]');
        b.disabled=!tracks[i+d];
        b.onclick=()=>{const list=tracks.slice();[list[i],list[i+d]]=[list[i+d],list[i]];saveList(edit.name,list)};
      }
    }
  }
  function renderQueue(){
    const match=!!state.track&&playingList.length===state.len&&key(playingList[state.idx-1])===key(state.track);
    const queue=match?playingList.slice(state.idx):[];
    $('queueInfo').textContent='';
    if(!state.track){
      $('queueTitle').textContent='Start listening';
      const choices=library.saved.length?library.saved:library.builtin;
      if(choices.length)rows($('queue'),choices.slice(0,4),i=>play(choices.slice(0,100),i));else $('queue').innerHTML=empty('Music2','No tracks yet','Add a YouTube link to start.');
    }else if(!match||state.shuffle){
      $('queueTitle').textContent=state.shuffle?'Shuffle on':'Car queue';
      $('queue').innerHTML='';
      $('queueInfo').textContent='Track '+state.idx+' of '+state.len+(state.shuffle?' · Random order':' · In-game queue');
    }else{
      $('queueTitle').textContent='Up next';
      if(queue.length)rows($('queue'),queue,i=>play(playingList,state.idx+i),null,state.idx);
      else {
        $('queue').innerHTML='';
        $('queueInfo').textContent=state.rep==='one'?'Repeating this track':state.rep==='all'?'Repeating this queue':'End of queue';
      }
    }
  }
  function renderLibrary(){
    $('libSource').textContent=live?'FIVEM PROFILE':'ON THIS PHONE';
    const filters={builtin:live?'Built-in':'Demo',saved:'Saved',recent:'Recent'};
    $('filter').innerHTML=Object.entries(filters).map(([k,name])=>'<button data-view="'+k+'" aria-pressed="'+(k===section)+'">'+name+'</button>').join('');
    $('filter').querySelectorAll('button').forEach(b=>b.onclick=()=>{section=b.dataset.view;$('search').value='';renderLibrary()});
    const q=$('search').value.toLowerCase().trim();
    const found=library[section].filter(t=>[display(t),subtitle(t),t.videoId].some(s=>s&&s.toLowerCase().includes(q)));
    if(!found.length)$('songs').innerHTML=empty(q?'Search':section==='saved'?'Heart':'Disc3',q?'No tracks found':(live&&!libraryReady?'Loading your library…':section==='saved'?'No saved songs':section==='recent'?'No recent tracks':'No built-in tracks'),q?'Try another title or artist.':section==='saved'?'Use the heart to save a track.':'');
    else rows($('songs'),found,i=>{const start=Math.max(0,i-99);play(found.slice(start,start+100),i-start)});
  }
  $('search').oninput=renderLibrary;
  function refreshCollection(){
    if(!live)persist();
    if(opened&&!library.playlists.some(p=>p.name===opened))opened=null;
    renderPage();
  }
  function mutation(cmd,body,check,success,after){
    if(pending)return notify('Waiting for the previous change.');
    if(!libraryReady)return notify('Waiting for your FiveM library.');
    if(!send(cmd,body))return;
    const token={check,success,after};pending=token;
    token.timer=setTimeout(()=>{
      if(pending!==token)return;
      pending=null;notify('No confirmation from the radio. Refresh before trying again.');send('refresh');
    },6000);
  }
  function settle(){
    if(!pending||!pending.check(library))return;
    const p=pending;pending=null;clearTimeout(p.timer);if(p.success)notify(p.success);p.after?.();
  }
  function toggleFav(t) {
    if(!t)return;
    const found=library.saved.some(x=>key(x)===key(t));
    const msg=found?'Removed from saved':'Track saved';
    if(live){
      if(t.kind!=='youtube')return notify('Only YouTube tracks can be saved as car favourites.');
      mutation(found?'removeSong':'saveSong',{videoId:t.videoId,title:t.title},c=>c.saved.some(x=>key(x)===key(t))!==found,msg);
    }else{
      library.saved=found?library.saved.filter(x=>key(x)!==key(t)):[t,...library.saved].slice(0,200);
      refreshCollection();notify(msg);
    }
  }
  $('favorite').onclick=()=>toggleFav(state.track);
  function trackOptions(t,edit,i) {
    if(!t)return;
    const saved=library.saved.some(x=>key(x)===key(t)),current=key(t)===key(state.track);
    const canSave=t.kind==='youtube'||!live;
    const opts=[current?'':choice('optPlay','Play','Play now'),canSave?choice('optSave','Heart',saved?'Remove from saved':'Save track'):'',
      t.kind!=='stream'?choice('optList','ListPlus','Add to playlist'):'',
      edit?choice('optRemove','Minus','Remove from playlist','danger'):'',
      current?choice('optStop','Square','Stop playback'):''];
    dialog(display(t),'<div class="options">'+opts.join('')+'</div>');
    if($('optPlay'))$('optPlay').onclick=()=>{sheet.close();play([t])};
    if($('optSave'))$('optSave').onclick=()=>{sheet.close();toggleFav(t)};
    if($('optList'))$('optList').onclick=()=>pickList(t);
    if($('optRemove'))$('optRemove').onclick=()=>{sheet.close();saveList(edit.name,edit.tracks.filter((_,k)=>k!==i))};
    if($('optStop'))$('optStop').onclick=()=>{sheet.close();if(live)send('stop');else{audio.pause();audio.currentTime=0;state.paused=true;renderSong()}};
  }
  $('songMenu').onclick=()=>trackOptions(state.track);
  function saveList(name,tracks,after) {
    if(!nameOK(name))return notify('Use a name of 1–30 bytes.');
    if(tracks.length>100)return notify('A playlist can contain up to 100 tracks.');
    const exists=library.playlists.find(l=>l.name===name);
    if(exists?.blocked)return notify('Edit this playlist in the car.');
    if(live){
      if(tracks.some(t=>!track(t)))return notify('Only car library tracks and YouTube links can be synced.');
      mutation('savePlaylist',{name,tracks},c=>c.playlists.some(l=>l.name===name&&equal(l.tracks,tracks)),after?'':'Playlist saved',after);
    }else{
      if(exists)exists.tracks=tracks;else library.playlists.push({name,tracks});
      refreshCollection();if(after)after();else notify('Playlist saved');
    }
  }
  function deleteList(name,after){
    if(live)mutation('deletePlaylist',{name},c=>!c.playlists.some(l=>l.name===name),after?'':'Playlist deleted',after);
    else {library.playlists=library.playlists.filter(l=>l.name!==name);refreshCollection();if(after)after();else notify('Playlist deleted')}
  }
  function nameDialog(old=null,initial=[]) {
    dialog(old?'Rename playlist':'New playlist','<form id="nameForm"><label>Playlist name<input class="field" id="listName" maxlength="30" required autofocus autocomplete="off" placeholder="Night drive"></label><button class="chrome">'+(old?'Rename':'Create playlist')+'</button></form>');
    if(old){$('listName').value=old.name;$('listName').select()}
    $('nameForm').onsubmit=e=>{
      e.preventDefault();const name=$('listName').value.trim();
      if(!nameOK(name))return notify('Choose a shorter name. The radio accepts up to 30 UTF-8 bytes.');
      if(library.playlists.some(l=>l.name.toLowerCase()===name.toLowerCase()))return notify('A playlist with that name already exists.');
      const openNew=()=>{go('playlists');opened=name;renderLists();notify(old?'Playlist renamed':'Playlist created')};
      sheet.close();
      saveList(name,old?old.tracks:initial,()=>{
        if(!old)return openNew();
        const check=library.playlists.find(p=>p.name===old.name);
        if(!check||check.blocked||!equal(check.tracks,old.tracks)){notify('Original changed. Both copies were kept.');return}
        deleteList(old.name,openNew);
      });
    };
  }
  function pickList(t){
    const choices=library.playlists.filter(l=>!l.blocked);
    dialog('Add to playlist','<div class="options">'+choice('newFromTrack','Plus','New playlist')+choices.map((l,i)=>choice('addList'+i,'ListMusic',l.name)).join('')+'</div>');
    $('newFromTrack').onclick=()=>nameDialog(null,[t]);
    choices.forEach((l,i)=>$('addList'+i).onclick=()=>addToList(l,t));
  }
  function addToList(l,t){
    if(l.tracks.length>=100)return notify('This playlist is full.');
    if(l.tracks.some(x=>key(x)===key(t)))return notify('This track is already in the playlist.');
    sheet.close();saveList(l.name,[...l.tracks,t]);
  }
  function addDialog(list=null,linkOnly=false) {
    const pool=[...new Map([...library.builtin,...library.saved,...library.recent].map(t=>[key(t),t])).values()];
    const options=pool.map((t,i)=>'<option value="'+i+'">'+esc(display(t))+'</option>').join('');
    const fromLib=!linkOnly&&options?'<label>Choose from library<select id="pickTrack"><option value="">Select a track</option>'+options+'</select></label>':'';
    const buttons=list?'<button class="chrome" value="list">Add to playlist</button>':'<div class="dialogActions"><button class="secondary" value="save">Add to playlist</button><button class="chrome" id="playLink" value="play">'+(live?'Play in car':'Play')+'</button></div>';
    dialog(list?'Add to '+list.name:linkOnly?'Add YouTube link':'Add track','<form id="trackForm">'+fromLib+'<label>YouTube link or video ID<input class="field" id="url" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="2048" placeholder="https://youtu.be/…" '+(linkOnly?'autofocus':'')+'></label><label id="labelTitle">Track title (optional)<input class="field" id="inputTitle" maxlength="90" placeholder="Song title"></label>'+(!live?'<p>YouTube links can be saved on this phone. Pair a car to play them in FiveM.</p>':'')+buttons+'</form>');
    if($('pickTrack'))$('pickTrack').onchange=()=>{
      if($('pickTrack').value!=='')$('url').value='';
      $('labelTitle').hidden=$('pickTrack').value!=='';
    };
    $('url').oninput=()=>{if($('pickTrack'))$('pickTrack').value='';$('labelTitle').hidden=false};
    $('trackForm').onsubmit=e=>{
      e.preventDefault();const pick=$('pickTrack')?.value??'';
      const id=youtube($('url').value);
      if(pick===''&&!id)return notify('Paste a valid YouTube video link or select a track.');
      const t=pick!==''?pool[+pick]:{kind:'youtube',videoId:id,title:clean($('inputTitle').value,90)||'YouTube'};
      if(list)return addToList(list,t);
      if(e.submitter?.value==='save')return pickList(t);
      if(!live&&t.kind==='youtube')return notify('Use “Add to playlist” now, or pair a car to play this link.');
      sheet.close();play([t]);
    };
  }
  $('add').onclick=()=>addDialog();$('newLink').onclick=()=>addDialog(null,true);
  function renderLists(){
    const root=$('lists'),list=library.playlists.find(l=>l.name===opened);
    if(!list){
      root.innerHTML='<div class="head sectionHead"><div><div class="eyebrow">'+(live?'FIVEM PROFILE':'ON THIS PHONE')+'</div><h2>Playlists</h2></div><button class="chrome" id="newList">'+icon('Plus')+'New playlist</button></div><div class="gridList" id="cards"></div>';
      $('newList').onclick=()=>nameDialog();
      if(!library.playlists.length)$('cards').innerHTML=empty('ListMusic','No playlists yet','Create one and add a track from your library or a YouTube link.');
      for(const p of library.playlists){
        const b=document.createElement('button');b.className='playlistCard';
        b.innerHTML=thumb(p.tracks[0])+'<span class="textBlock"><strong>'+esc(p.name)+'</strong><small>'+(p.blocked?'View in car':p.tracks.length+' track'+(p.tracks.length===1?'':'s'))+'</small></span>'+icon('ChevronRight');
        b.onclick=()=>{opened=p.name;renderLists()};$('cards').append(b);
      }
      if(live&&device.playlists.some(p=>p.tracks.some(t=>t.kind==='youtube'))){
        root.insertAdjacentHTML('beforeend','<div class="head sectionHead"><h3>On this phone</h3></div><div class="options" id="localLists"></div>');
        device.playlists.forEach(p=>{
          const tracks=p.tracks.filter(t=>t.kind==='youtube');
          if(!tracks.length)return;
          const b=document.createElement('button');b.className='choice';b.innerHTML=icon('Upload')+'Copy '+esc(p.name)+' to car · '+tracks.length+' YouTube';
          b.onclick=()=>{nameDialog(null,tracks);$('listName').value=p.name};$('localLists').append(b);
        });
      }
      return;
    }
    root.innerHTML='<div class="head sectionHead"><button class="icon" id="backLists" aria-label="All playlists">'+icon('ChevronLeft')+'</button><div class="textBlock" style="flex:1"><h2>'+esc(list.name)+'</h2><p>'+list.tracks.length+' tracks</p></div><button class="icon" id="listMenu" aria-label="Playlist actions">'+icon('Ellipsis')+'</button></div><div class="dialogActions"><button class="chrome" id="playList">'+icon('Play')+'Play all</button><button class="secondary" id="addList">'+icon('Plus')+'Add track</button></div><div id="listRows" class="items" style="margin-top:17px"></div>';
    $('backLists').onclick=()=>{opened=null;renderLists()};
    $('listMenu').disabled=$('addList').disabled=list.blocked;
    $('playList').disabled=list.blocked||!list.tracks.length;
    $('playList').onclick=()=>play(list.tracks);$('addList').onclick=()=>addDialog(list);
    $('listMenu').onclick=()=>{
      dialog(list.name,'<div class="options">'+choice('rename','Pencil','Rename playlist')+choice('delete','Trash2','Delete playlist','danger')+'</div>');
      $('rename').onclick=()=>nameDialog(list);$('delete').onclick=()=>confirmAction('Delete playlist?','“'+list.name+'” will be deleted from '+(live?'your FiveM profile.':'this phone.'),'Delete',()=>deleteList(list.name));
    };
    if(list.blocked)$('listRows').innerHTML=empty('Radio','Open this playlist in the car','It contains a stream or another item that cannot be edited on mobile.');
    else if(!list.tracks.length)$('listRows').innerHTML=empty('Music2','This playlist is empty','Add a track to get started.');
    else rows($('listRows'),list.tracks,i=>play(list.tracks,i),list);
  }

  function backToDevice(message) {
    ++attempt;link=null;live=false;libraryReady=false;library=device;
    if(pending)clearTimeout(pending.timer);pending=null;
    dragging=false;hold.volume=hold.bass=hold.seek=0;sliders.volume=sliders.bass=null;
    playingList=demos.slice();selected=0;
    state={paused:true,idx:1,len:3,shuffle:false,rep:'all',position:0,volume:prefs.volume,bass:prefs.bass};
    sheet.close();loadDemo(demos[0],false);go('player');if(message)notify(message);
  }
  function applyState(d) {
    const t=track(d.track)||(d.track?.kind==='stream'?{kind:'stream',title:clean(d.track.title)}:null);
    const changed=key(t)!==key(state.track)||state.idx!==d.idx||state.len!==d.len;
    if(changed){hold.seek=0;dragging=false}
    const now=performance.now();
    const dmax=clamp(d.duration,0,86400);
    Object.assign(state,{track:t,idx:clamp(d.idx,0,100),len:clamp(d.len,0,100),paused:!!d.paused,
      shuffle:!!d.shuffle,rep:['all','one','off'].includes(d.rep)?d.rep:'all',plate:clean(d.plate,14),
      duration:dmax,subs:!!d.subs,dsp:d.dsp,controlReady:d.controlReady!==false,outsideControl:!!d.outsideControl});
    if(now>hold.seek){state.position=clamp(d.position,0,86400);anchored=now}
    for(const k of ['bass','volume'])if(now>hold[k])state[k]=clamp(d[k]);
    if(changed||state.shuffle!==applyState.shuffle){renderQueue();applyState.shuffle=state.shuffle}
    $('mini').hidden=page==='player'||!state.track;renderSong();
  }
  function forgetPairing(){
    savedLink=null;try{localStorage.removeItem('nc.audio.pairing')}catch{}
  }
  function stopScanner(){scanner?.stop();scanner=null}
  function scanCode(){
    dialog('Scan car QR code','<p>Open <strong>PAIR PHONE</strong> in your car, then point the camera at the QR code on your monitor.</p><div class="scanFrame"><video id="qrVideo" autoplay muted playsinline aria-label="QR camera preview"></video><span aria-hidden="true"></span></div><p id="cameraNote">Allow camera access to scan. Images stay on this device.</p><div class="dialogActions"><button class="secondary" id="scanAgain" hidden>Try camera again</button><button class="secondary" id="enterCode">Enter code instead</button></div>');
    $('enterCode').onclick=()=>pairDialog();
    $('scanAgain').onclick=()=>scanCode();
    scanner=NCScan.start({video:$('qrVideo'),onCode:code=>dial(code),onError:message=>{
      if(!$('cameraNote'))return;
      $('cameraNote').textContent=message;$('scanAgain').hidden=false;
    }});
  }
  function dial(value,resume=false){
    if(resume ? !NCWire.sessionValid(value) : !NCWire.valid(NCWire.clean(value)))return notify('Enter the 12 characters shown in FiveM.');
    const n=++attempt;link?.disconnect();link=null;networkReady=false;
    if(!resume){forgetPairing();reconnecting=false}
    else reconnecting=true;
    stopScanner();
    if(!resume)dialog('Connecting…','<p>Connecting to your car…</p><button class="secondary" id="cancelLink">Cancel</button>');
    const cancel=()=>{
      if(n!==attempt||live)return;
      ++attempt;link?.disconnect();link=null;networkReady=false;reconnecting=false;forgetPairing();sheet.close();renderSong();
    };
    if(!resume)$('cancelLink').onclick=$('cancel').onclick=cancel;
    const onCancel=()=>{if(!live)cancel()};
    if(!resume)sheet.addEventListener('cancel',onCancel,{once:true});
    sheet.onclick=e=>{if(e.target===sheet&&!live&&!resume)cancel()};
    let confirmed=false;
    const handlers={
      session(session){
        if(n!==attempt)return;
        savedLink={...session};write('pairing',savedLink);
      },
      status(status){
        if(n!==attempt)return;
        if(status==='reconnecting'){
          networkReady=false;reconnecting=true;renderSong();
        }
      },
      open(){if(n===attempt)confirmed=true},
      data(d){
        if(n!==attempt||!confirmed)return;
        if(d.type==='state'||d.type==='library'){
          const recovered=reconnecting;
          networkReady=true;reconnecting=false;
          if(!live){
            live=true;audio.pause();audio.removeAttribute('src');audio.load();audio.dataset.id='';
            sheet.onclick=null;sheet.removeEventListener('cancel',onCancel);sheet.close();
            playingList=[];selected=0;dragging=false;hold.volume=hold.bass=hold.seek=0;
            library=collection({});libraryReady=false;
            state={track:null,idx:0,len:0,volume:0,bass:.6,position:0,duration:0,shuffle:false,rep:'all',paused:true};
            go('player');
            notify(recovered?'Reconnected to your car.':'Car connected.');
          }else if(recovered){
            if($('retryLink'))sheet.close();
            notify('Reconnected to your car.');
          }
        }
        if(d.type==='state'&&live)applyState(d);
        else if(d.type==='availability'&&live){state.controlReady=d.controlReady!==false;state.outsideControl=!!d.outsideControl;renderSong()}
        else if(d.type==='library'&&live){library=collection(d);libraryReady=true;settle();refreshCollection()}
        else if(d.type==='notice')notify(clean(d.message,160));
      },
      close(msg){
        sheet.removeEventListener('cancel',onCancel);
        if(n!==attempt)return;
        sheet.onclick=null;link=null;networkReady=false;reconnecting=false;forgetPairing();
        if(live)backToDevice(msg);else{renderSong();pairDialog(msg)}
      }
    };
    link=resume?NCWire.resume(value,handlers):NCWire.dial(value,handlers);
    renderSong();
  }
  function pairDialog(message=''){
    if(reconnecting){
      dialog('Reconnecting to your car','<p>Your pairing is saved. Keep the app open while it reconnects. If you restarted FiveM or ended the pairing, scan a new code.</p><div class="options">'+choice('retryLink','RefreshCw','Retry connection')+choice('scanQr','ScanLine','Scan a new QR code')+choice('unpair','Unplug','Forget this car')+'</div>');
      $('retryLink').onclick=()=>{link?.wake();notify('Trying to reconnect…')};
      $('unpair').onclick=()=>{forgetPairing();link?.disconnect()};
      $('scanQr').onclick=()=>scanCode();return;
    }
    if(live){
      dialog('Connected to '+(state.plate||'your car'),'<p>'+(savedLink?'Pairing is saved on this device. The app reconnects automatically after short interruptions. ':'')+(state.outsideControl?'You can leave the car and control it while nearby. Pairing stays with this vehicle.':'Use Disconnect car to end this session.')+'</p><div class="options">'+choice('syncCar','RefreshCw','Refresh library')+choice('unpair','Unplug','Disconnect car')+'</div>');
      $('syncCar').onclick=()=>{send('refresh');sheet.close()};$('unpair').onclick=()=>link?.disconnect();
      return;
    }
    dialog('Pair your car','<p>In the driver’s seat, type <code>/ncradio</code> in FiveM or select <strong>PAIR PHONE</strong>.</p><button class="chrome scanButton" id="scanQr">'+icon('ScanLine')+'Scan QR code</button><p class="pairDivider">Or enter the code shown in your car</p><form id="pairForm"><label>One-time code<input class="field" placeholder="XXXX XXXX XXXX" id="pairCode" maxlength="24" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false"></label><button class="secondary">'+icon('Smartphone')+'Connect</button></form><p>The code expires in two minutes. Your paired car will be remembered on this device.</p>');
    if(message)notify(message);
    $('scanQr').onclick=()=>scanCode();
    $('pairForm').onsubmit=e=>{e.preventDefault();dial($('pairCode').value)};
  }
  $('connect').onclick=()=>pairDialog();
  function wakeConnection(){
    if(document.hidden)return;
    link?.wake();
    if(!link&&NCWire.sessionValid(savedLink))dial(savedLink,true);
  }
  window.addEventListener('pagehide',()=>{stopScanner();link?.suspend(true)});
  window.addEventListener('pageshow',wakeConnection);
  window.addEventListener('online',wakeConnection);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){if(scanner){stopScanner();sheet.close()}link?.suspend()}
    else wakeConnection();
  });
  function readCode(){
    const code=new URLSearchParams(location.hash.slice(1)).get('pair');
    if(!code)return false;
    try{history.replaceState(null,'',location.pathname+location.search)}catch{}
    if(!live&&NCWire.valid(NCWire.clean(code))){dial(code);return true}
    return false;
  }
  addEventListener('hashchange',readCode);
  loadDemo(demos[0],false);go('player');
  if(!readCode()&&NCWire.sessionValid(savedLink))dial(savedLink,true);
  if(location.protocol==='https:' && 'serviceWorker' in navigator && !window.NCInline){
    const wasControlled=!!navigator.serviceWorker.controller;let reloading=false;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(wasControlled&&!reloading){reloading=true;stopScanner();link?.suspend(true);location.reload()}
    });
    navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
      document.addEventListener('visibilitychange',()=>{if(!document.hidden)reg.update().catch(()=>{})});
    }).catch(()=>{});
  }
})();
