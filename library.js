/* One persistent library for connected and unconnected use. */
(function(root){
  'use strict';
  const {collection,track,key,equal,nameOK,demos}=root.NCA;
  const copy=x=>JSON.parse(JSON.stringify(x));
  const unique=(items,max)=>{
    const found=new Map();for(const t of items)if(!found.has(key(t)))found.set(key(t),t);
    return [...found.values()].slice(0,max);
  };
  const songs=(items,max=200)=>unique((Array.isArray(items)?items:[]).map(t=>track(t,true)).filter(Boolean),max);
  const slot=op=>op.cmd.endsWith('Song')?'song:'+op.body.videoId:'list:'+op.body.name;
  const canSync=list=>!list.blocked&&list.tracks.every(t=>!!track(t));
  function matches(remote,op){
    const b=op.body;
    if(op.cmd==='saveSong')return remote.saved.some(t=>t.kind==='youtube'&&t.videoId===b.videoId);
    if(op.cmd==='removeSong')return !remote.saved.some(t=>t.kind==='youtube'&&t.videoId===b.videoId);
    const list=remote.playlists.find(l=>l.name===b.name);
    return op.cmd==='deletePlaylist'?!list:!!list&&!list.blocked&&equal(list.tracks,b.tracks);
  }
  function cleanOp(op){
    if(!op||!Number.isSafeInteger(op.id)||op.id<1)return null;
    const {cmd,body:b}=op;if(!b)return null;
    if(cmd==='saveSong'||cmd==='removeSong'){
      const t=track({kind:'youtube',videoId:b.videoId,title:b.title});
      return t?{id:op.id,cmd,body:{videoId:t.videoId,title:t.title},sent:op.sent===true}:null;
    }
    if(!nameOK(b.name))return null;
    if(cmd==='deletePlaylist')return {id:op.id,cmd,body:{name:b.name}};
    if(cmd!=='savePlaylist'||!Array.isArray(b.tracks)||b.tracks.length>100)return null;
    const tracks=b.tracks.map(t=>track(t));if(tracks.some(t=>!t))return null;
    const base=Array.isArray(op.base)?op.base.map(t=>track(t)).filter(Boolean):null;
    return {id:op.id,cmd,body:{name:b.name,tracks},base,sent:op.sent===true};
  }
  function create(saved,legacy){
    const restoring=saved?.version===1;
    let remote=collection(restoring?saved.remote:{});
    let localSaved=songs(restoring?saved.localSaved:[]).filter(t=>t.kind!=='youtube');
    let localLists=collection({playlists:restoring?saved.localLists:[]},true).playlists;
    let recent=songs(restoring?saved.recent:legacy?.recent,30);
    let pending=restoring?(Array.isArray(saved.pending)?saved.pending:[]).map(cleanOp).filter(Boolean):[];
    let sequence=Math.max(0,...pending.map(op=>op.id));
    function enqueue(cmd,body){
      const op={id:++sequence,cmd,body:copy(body)};
      const prior=pending.find(x=>slot(x)===slot(op));
      if(prior?.sent)op.sent=true;
      if(cmd==='savePlaylist')op.base=prior?.base??copy(remote.playlists.find(l=>l.name===body.name)?.tracks??null);
      pending=pending.filter(x=>slot(x)!==slot(op));pending.push(op);
    }
    if(!restoring){
      const seed=collection(legacy,true);
      localSaved=seed.saved.filter(t=>t.kind!=='youtube');
      for(const t of seed.saved)if(t.kind==='youtube')enqueue('saveSong',{videoId:t.videoId,title:t.title});
      for(const l of seed.playlists){
        if(canSync(l))enqueue('savePlaylist',{name:l.name,tracks:l.tracks});
        else localLists.push(l);
      }
    }
    function view(){
      let saved=unique([...remote.saved,...localSaved],200);
      const lists=new Map(remote.playlists.map(l=>[l.name,copy(l)]));
      for(const l of localLists)lists.set(l.name,copy(l));
      for(const op of pending){
        const b=op.body;
        if(op.cmd==='saveSong')saved=unique([{kind:'youtube',videoId:b.videoId,title:b.title},...saved],200);
        else if(op.cmd==='removeSong')saved=saved.filter(t=>t.kind!=='youtube'||t.videoId!==b.videoId);
        else if(op.cmd==='savePlaylist')lists.set(b.name,{name:b.name,tracks:copy(b.tracks),blocked:false});
        else if(op.cmd==='deletePlaylist')lists.delete(b.name);
      }
      return {builtin:remote.builtin,saved,recent,playlists:[...lists.values()],demo:demos};
    }
    function spareName(name,used){
      for(let n=1;;n++){
        const suffix=' - Phone'+(n>1?' '+n:'');let stem=name;
        while(stem&&!nameOK(stem+suffix))stem=Array.from(stem).slice(0,-1).join('');
        const candidate=stem+suffix;
        if(!used.has(candidate)){used.add(candidate);return candidate;}
      }
    }
    function receive(data,inFlight=null,reconcile=false){
      const incoming=collection(data);
      const acknowledged=!!inFlight&&matches(incoming,inFlight);
      if(acknowledged)pending=pending.filter(op=>op.id!==inFlight.id);
      const renamed=[];
      if(reconcile){
        const used=new Set([...incoming.playlists.map(l=>l.name),...localLists.map(l=>l.name),...pending.filter(op=>op.body.name).map(op=>op.body.name)]);
        for(const l of localLists){
          if(incoming.playlists.some(r=>r.name===l.name)){
            l.name=spareName(l.name,used);renamed.push(l.name);
          }
        }
        for(const op of pending){
          if(op.cmd!=='savePlaylist')continue;
          const other=incoming.playlists.find(l=>l.name===op.body.name);
          if(other&&!matches(incoming,op)&&(other.blocked||!op.base||!equal(other.tracks,op.base))){
            op.body.name=spareName(op.body.name,used);op.base=null;renamed.push(op.body.name);
          }
        }
      }
      if(!equal(incoming.recent,remote.recent))recent=unique([...incoming.recent,...recent],30);
      remote=incoming;
      return {acknowledged,renamed};
    }
    function favourite(value,save){
      const t=track(value,true);if(!t)throw Error('This track cannot be saved.');
      if(t.kind==='youtube'){
        const unsent=pending.find(op=>op.cmd==='saveSong'&&op.body.videoId===t.videoId&&!op.sent);
        if(!save&&unsent&&!remote.saved.some(x=>key(x)===key(t)))pending=pending.filter(op=>op.id!==unsent.id);
        else enqueue(save?'saveSong':'removeSong',{videoId:t.videoId,title:t.title});
      }
      else localSaved=save?unique([t,...localSaved],200):localSaved.filter(x=>key(x)!==key(t));
    }
    function savePlaylist(name,items){
      if(!nameOK(name))throw Error('Use a name of 1–30 bytes.');
      if(!Array.isArray(items)||items.length>100)throw Error('A playlist can contain up to 100 tracks.');
      const tracks=items.map(t=>track(t,true));
      if(tracks.some(t=>!t))throw Error('This playlist contains unsupported tracks.');
      if(view().playlists.find(l=>l.name===name)?.blocked)throw Error('Edit this playlist in the car.');
      const local=tracks.some(t=>t.kind==='demo');
      if(local&&(remote.playlists.some(l=>l.name===name)||pending.some(op=>op.cmd==='savePlaylist'&&op.body.name===name)))
        throw Error('Create a separate playlist for demo tracks.');
      localLists=localLists.filter(l=>l.name!==name);
      if(local)localLists.push({name,tracks,blocked:false});
      else enqueue('savePlaylist',{name,tracks});
    }
    function deletePlaylist(name){
      if(!nameOK(name))throw Error('Invalid playlist name.');
      const onlyLocal=localLists.some(l=>l.name===name)&&!remote.playlists.some(l=>l.name===name);
      localLists=localLists.filter(l=>l.name!==name);
      const unsent=pending.find(op=>op.cmd==='savePlaylist'&&op.body.name===name&&!op.sent);
      if(unsent&&!remote.playlists.some(l=>l.name===name))pending=pending.filter(op=>op.id!==unsent.id);
      else if(!onlyLocal)enqueue('deletePlaylist',{name});
    }
    return {
      view,receive,favourite,savePlaylist,deletePlaylist,
      record(value){const t=track(value,true);if(t)recent=unique([t,...recent],30);},
      sent(id){const op=pending.find(op=>op.id===id);if(op)op.sent=true;},
      next(){return pending[0]||null;},
      export(){return copy({version:1,remote,localSaved,localLists,recent,pending});}
    };
  }
  root.NCLibrary={create};
})(globalThis);
