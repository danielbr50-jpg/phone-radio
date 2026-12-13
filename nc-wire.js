/* NC Audio 1.1. Shared phone/NUI transport. Session keys never enter URLs or logs. */
(function(root){
  'use strict';
  const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ',enc=new TextEncoder();
  const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
  const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
  const clean=s=>String(s||'').replace(/[\s-]/g,'').toUpperCase();
  const valid=s=>typeof s==='string' && s.length===12 && [...s].every(c=>alphabet.includes(c));
  const sessionValid=s=>!!s && /^nc-audio-v1-[a-f0-9]{32}$/.test(s.peer||'')
    && /^[a-f0-9]{64}$/.test(s.key||'') && Number.isFinite(s.expires) && s.expires>Date.now();
  const IDLE=30*60*1000,LIFETIME=12*60*60*1000,STALE=90000;
  async function identity(secret,id){
    if(!crypto.subtle)throw Error('Open the app over HTTPS to pair.');
    const prefix='nc-audio-v1-';
    const peer=id||prefix+hex(await crypto.subtle.digest('SHA-256',enc.encode(prefix+secret))).slice(0,32);
    const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    return {id:peer,proof:async text=>hex(await crypto.subtle.sign('HMAC',key,enc.encode(prefix+text)))};
  }
  function link(host,value,cb){
    let code=host?Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>alphabet[n&31]).join(''):clean(value);
    let ticket=!host && typeof value==='object'?value:null;
    let paired=!!ticket,peer=null,active=null,ident=null,closed=false,closing=false,ready=false,starting=false;
    let suspended=false,sleeping=false,retry=null,attempts=0,last=Date.now(),offlineSince=paired?Date.now():0;
    let expiry=Date.now()+(host?120000:30000),heartbeat=null;
    const pending=new Map();
    const emit=(event,...args)=>{if(!closed)cb[event]?.(...args)};
    const clearPending=()=>{
      for(const [conn,timer] of pending){clearTimeout(timer);pending.delete(conn);try{conn.close()}catch{}}
    };
    function close(message){
      if(closed)return;
      closed=true;ready=false;code='';ticket=null;clearTimeout(retry);clearInterval(heartbeat);
      const old=active;active=null;clearPending();
      try{old?.close()}catch{}try{peer?.destroy()}catch{}
      cb.close?.(message||'Disconnected.');
    }
    function raw(data){
      if(!active?.open||closed)return false;
      try{active.send(data);return true}catch{return false}
    }
    function expire(){
      const now=Date.now();
      if(!paired && now>=expiry){close(host?'Pairing code expired.':'No connection. Check the code and network.');return true}
      if(paired && ticket && (now>=ticket.expires || (offlineSince && now-offlineSince>=IDLE))){
        close('Pairing expired. Scan the code in the car again.');return true;
      }
      return false;
    }
    function schedule(immediate=false){
      if(closed||closing||retry||suspended||expire())return;
      const delay=immediate?0:Math.min(15000,1000*Math.pow(1.7,Math.min(attempts++,6)));
      retry=setTimeout(()=>{retry=null;ensurePeer()},delay);
    }
    function recovering(){
      if(closed||closing)return;
      if(paired && !ticket){close('Connection lost. Update the FiveM remote to enable automatic reconnection.');return}
      ready=false;
      if(!offlineSince)offlineSince=Date.now();
      emit('status',paired?'reconnecting':'connecting');
      schedule();
    }
    function lose(){
      const old=active;active=null;ready=false;
      try{old?.close()}catch{}
      recovering();
    }
    function send(data){
      if(!ready||!active?.open||closed||closing||suspended||sleeping)return false;
      // Do not queue obsolete car states while the browser is asleep or the network is stalled.
      if((active.dataChannel?.bufferedAmount||0)>131072)return false;
      if(raw(data))return true;
      lose();return false;
    }
    function connected(conn){
      const old=active;
      active=conn;ready=true;sleeping=false;offlineSince=0;last=Date.now();attempts=0;paired=true;code='';
      clearTimeout(retry);retry=null;
      if(old && old!==conn)try{old.close()}catch{}
      for(const [other,timer] of pending){clearTimeout(timer);pending.delete(other);if(other!==conn)try{other.close()}catch{}}
      if(ticket)emit('session',{...ticket});
      emit('status','connected');emit('open');
    }
    function attach(conn){
      if(closed || closing || pending.size>=3 || (!host && (ready||pending.size))){conn.close();return}
      let stage=host?'wait':'challenge',nonce,handshakeIdent=ident,done=false,nextTicket=null,nextIdentity=null,resuming=paired;
      const timer=setTimeout(()=>reject(),20000);
      pending.set(conn,timer);
      function reject(){
        if(done||closed)return;done=true;pending.delete(conn);clearTimeout(timer);
        try{conn.close()}catch{}
        if(!host)recovering();
      }
      function opened(){
        if(done||closed)return;
        if(host && stage==='wait'){
          if(expire())return;
          nonce=random(16);stage='proof';
          conn.send({type:'challenge',nonce,protocol:2,resuming});
        }
      }
      conn.on('open',opened);
      conn.on('data',async data=>{
        if(closed||!data||typeof data!=='object')return;
        if(active===conn && ready){
          if(!host&&suspended&&data.type!=='bye')return;
          last=Date.now();
          if(data.type==='bye'){close('Disconnected.');return}
          if(data.type==='sleep'){sleeping=true;offlineSince=Date.now();return}
          if(data.type==='ping'||data.type==='wake'){
            const wasSleeping=sleeping;sleeping=false;offlineSince=0;raw({type:'pong'});
            if(host && (wasSleeping||data.type==='wake'))emit('refresh');
            return;
          }
          if(data.type==='pong'){sleeping=false;offlineSince=0;return}
          emit('data',data);return;
        }
        if(done)return;
        try{
          const join=host?conn.peer:peer.id;
          if(!host && stage==='challenge' && data.type==='challenge' && /^[a-f0-9]{32}$/.test(data.nonce)){
            if(data.resuming && !ticket){close('This code has already been used. Run /ncradio new in the car.');return}
            if(ticket && data.protocol!==2){close('This car session has ended. Scan a new code.');return}
            stage='signing';nonce=data.nonce;
            const proof=await handshakeIdent.proof('phone|'+nonce+'|'+join);
            if(done||closed)return;
            stage='confirm';conn.send({type:'proof',proof});return;
          }
          if(host && stage==='proof' && data.type==='proof'){
            stage='checking';
            if(data.proof!==await handshakeIdent.proof('phone|'+nonce+'|'+join))return reject();
            // The original QR code cannot replace an already authenticated phone.
            if(closed||done||paired!==resuming||!conn.open)return reject();
            const proof=await handshakeIdent.proof('car|'+nonce+'|'+join);
            if(closed||done||paired!==resuming||!conn.open)return reject();
            nextTicket=ticket||{peer:ident.id,key:random(32),expires:Date.now()+LIFETIME};
            nextIdentity=await identity(nextTicket.key,nextTicket.peer);
            if(closed||done||paired!==resuming||!conn.open)return reject();
            stage='ack';conn.send({type:'confirm',proof,session:nextTicket,protocol:2});return;
          }
          if(!host && stage==='confirm' && data.type==='confirm'){
            stage='checking';
            if(data.proof!==await handshakeIdent.proof('car|'+nonce+'|'+join))return reject();
            if(closed||done||!conn.open)return reject();
            if(data.protocol===2){
              if(!sessionValid(data.session)||data.session.peer!==handshakeIdent.id)return reject();
              ticket={peer:data.session.peer,key:data.session.key,expires:data.session.expires};
              ident=await identity(ticket.key,ticket.peer);
              if(done||closed)return;
            }
            conn.send({type:'ack'});done=true;pending.delete(conn);clearTimeout(timer);connected(conn);return;
          }
          if(host && stage==='ack' && data.type==='ack'){
            stage='activating';
            if(done||closed||paired!==resuming||!conn.open)return reject();
            ticket=nextTicket;ident=nextIdentity;done=true;pending.delete(conn);clearTimeout(timer);connected(conn);return;
          }
          // Awaiting an async proof or identity is not a valid place for commands.
          reject();
        }catch{reject()}
      });
      const lost=()=>{
        clearTimeout(timer);pending.delete(conn);done=true;
        if(closed)return;
        if(active===conn){active=null;recovering()}
        else if(!host&&!ready)recovering();
      };
      conn.on('close',lost);conn.on('error',lost);
      if(conn.open)opened();
    }
    async function ensurePeer(){
      if(closed||closing||suspended||starting||!ident||expire())return;
      if(peer && !peer.destroyed){
        if(peer.disconnected){try{peer.reconnect()}catch{schedule()}return}
        if(!host&&!ready&&!pending.size&&peer.open){
          try{attach(peer.connect(ident.id,{reliable:true,serialization:'binary'}))}catch{schedule()}
        }
        return;
      }
      starting=true;
      try{
        const opts={secure:true,debug:0,config:{iceServers:[
          {urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}
        ]}};
        const p=host?new root.Peer(ident.id,opts):new root.Peer(opts);peer=p;
        p.on('connection',conn=>{if(p===peer&&host)attach(conn);else conn.close()});
        p.on('open',()=>{
          if(closed||p!==peer)return;
          if(host){if(!paired)emit('code',code)}
          else if(!ready&&!pending.size)attach(p.connect(ident.id,{reliable:true,serialization:'binary'}));
        });
        p.on('disconnected',()=>{if(p===peer&&!closed)schedule()});
        p.on('close',()=>{if(p!==peer||closed)return;peer=null;if(ready)lose();else recovering()});
        p.on('error',e=>{
          if(p!==peer||closed)return;
          if(['invalid-id','browser-incompatible','ssl-unavailable'].includes(e.type)){close('Pairing is unavailable in this browser.');return}
          if(e.type==='unavailable-id'){peer=null;try{p.destroy()}catch{}schedule();return}
          // PeerJS keeps some failed connection attempts registered until their timeout.
          if(e.type==='peer-unavailable'||e.type==='webrtc')clearPending();
          if(!ready)recovering();else schedule();
        });
      }catch{schedule()}finally{starting=false}
    }
    function suspend(release=false){
      if(closed||host)return;
      raw({type:'sleep'});suspended=true;clearTimeout(retry);retry=null;
      if(release && ticket){
        const p=peer,old=active;peer=null;active=null;ready=false;clearPending();
        try{old?.close()}catch{}try{p?.destroy()}catch{}
        if(!offlineSince)offlineSince=Date.now();
      }
    }
    function wake(){
      if(closed||host)return;
      suspended=false;
      if(expire())return;
      clearTimeout(retry);retry=null;attempts=0;
      if(ready && active?.open && Date.now()-last<STALE){raw({type:'wake'});return}
      if(active)lose();
      schedule(true);
    }
    async function start(){
      if(ticket){if(!sessionValid(ticket))throw Error('Pairing expired. Scan a new code.');ident=await identity(ticket.key,ticket.peer)}
      else{if(!valid(code))throw Error('Enter all 12 characters from the car.');ident=await identity(code)}
      if(closed)return;
      heartbeat=setInterval(()=>{
        if(closed||suspended||expire())return;
        if(ready){
          if(Date.now()-last>STALE){lose();return}
          raw({type:'ping'});
        }else if(!pending.size)schedule();
        if(peer?.disconnected)schedule();
      },10000);
      ensurePeer();
    }
    start().catch(e=>close(e.message||'Pairing unavailable.'));
    return {send,close,suspend,wake,disconnect(){
      if(closed||closing)return;
      closing=true;clearTimeout(retry);clearInterval(heartbeat);
      if(raw({type:'bye'}))setTimeout(()=>close('Disconnected.'),150);
      else close('Disconnected.');
    }};
  }
  root.NCWire={host:cb=>link(true,null,cb),dial:(code,cb)=>link(false,code,cb),
    resume:(session,cb)=>link(false,session,cb),sessionValid,clean,valid};
})(globalThis);

