/* NO CLEARANCE Audio · shared by the phone and the in-game NUI. */
(function (root) {
  'use strict';
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const enc = new TextEncoder();
  const hex = buf => Array.from(new Uint8Array(buf), n => n.toString(16).padStart(2,'0')).join('');
  const clean = s => String(s || '').replace(/[\s-]/g,'').toUpperCase();
  const valid = code => code.length === 12 && [...code].every(c => alphabet.includes(c));
  function generate() {
    return Array.from(crypto.getRandomValues(new Uint8Array(12)), n => alphabet[n & 31]).join('');
  }
  async function identity(code) {
    if (!valid(code)) throw Error('Enter all 12 characters from the car.');
    if (!crypto.subtle) throw Error('Open the app over HTTPS to pair.');
    const prefix = 'nc-audio-v1-';
    const id = prefix + hex(await crypto.subtle.digest('SHA-256',enc.encode(prefix + code))).slice(0,32);
    const key = await crypto.subtle.importKey('raw',enc.encode(code),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    return {id,proof:async text => hex(await crypto.subtle.sign('HMAC',key,enc.encode(prefix + text)))};
  }
  function link(host, value, callbacks) {
    let code = host ? generate() : clean(value), peer, active, auth = false, closed = false, last = 0;
    let pending = new Set(), timer, heartbeat;
    const run = (k,...args) => { if (!closed && callbacks[k]) callbacks[k](...args); };
    function close(message) {
      if (closed) return;
      closed = true; code = '';
      clearTimeout(timer); clearInterval(heartbeat);
      for (const conn of pending) {try {conn.close()} catch {}}
      pending.clear();
      try {active?.close()} catch {}
      try {peer?.destroy()} catch {}
      callbacks.close?.(message || 'Disconnected.');
    }
    function send(data) {
      if (!auth || !active?.open || closed) return false;
      try {active.send(data); return true} catch {close('Connection lost. Pair again.'); return false}
    }
    function attach(conn, ident) {
      if (closed || auth || pending.size >= 3 || (!host && active)) {conn.close();return}
      pending.add(conn);
      let stage = host ? 'wait' : 'challenge', nonce, finished = false;
      const expire = setTimeout(()=>reject(),host ? 10000 : 20000);
      function reject() {
        if (finished) return; finished = true;
        pending.delete(conn); clearTimeout(expire);
        try {conn.close()} catch {}
        if (!host) close('Pairing failed. Check the code or generate a new one.');
      }
      function opened() {
        if (closed || auth || finished) return reject();
        if (host && stage === 'wait') {
          nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
          stage = 'proof'; conn.send({type:'challenge',nonce});
        }
      }
      conn.on('open',opened);
      if (conn.open) opened();
      conn.on('data',async data=>{
        if (closed || !data || typeof data !== 'object') return;
        if (auth) {
          if (conn !== active) return;
          last = Date.now();
          if (stage === 'ready') {
            if (data.type !== 'ack') { close('Pairing interrupted.');return }
            clearTimeout(timer);stage = 'connected';run('open');return;
          }
          if (data.type === 'ping') { send({type:'pong'});return }
          if (data.type === 'pong') return;
          if (data.type === 'bye') { close('Disconnected.');return }
          run('data',data);return;
        }
        if (finished) return;
        try {
          const join = host ? conn.peer : peer.id;
          if (stage === 'challenge' && data.type === 'challenge' && /^[a-f0-9]{32}$/.test(data.nonce)) {
            stage = 'signing';nonce = data.nonce;
            const proof = await ident.proof('phone|'+nonce+'|'+join);
            if (closed || finished) return;
            stage = 'confirm'; conn.send({type:'proof',proof});return;
          }
          if ((stage === 'proof' && data.type === 'proof') || (stage === 'confirm' && data.type === 'confirm')) {
            stage = 'checking';
            if (data.proof !== await ident.proof((host?'phone':'car')+'|'+nonce+'|'+join)) return reject();
            const proof = host ? await ident.proof('car|'+nonce+'|'+join) : '';
            if (closed || finished || auth || !conn.open) return reject();
            clearTimeout(expire);clearTimeout(timer);finished = true;pending.delete(conn);
            active = conn; auth = true; code = '';last = Date.now();
            if (host) {
              stage='ready';
              timer=setTimeout(()=>close('Pairing confirmation timed out.'),7000);
              conn.send({type:'confirm',proof});
            } else {
              stage='connected';
              conn.send({type:'ack'});
            }
            for(const other of [...pending]) other.close();
            // The one-time ID no longer needs to be reachable at the signalling server.
            try {peer.disconnect()} catch {}
            heartbeat = setInterval(()=>{
              if (Date.now()-last>45000) close('Connection timed out. Pair again.');
              else send({type:'ping'});
            },8000);
            if(!host) run('open');return;
          }
          reject();
        } catch {reject()}
      });
      function lost() {
        if (closed) return;
        if (active === conn) close('Connection lost. Pair again.');
        else reject();
      }
      conn.on('close',lost);conn.on('error',lost);
    }
    async function start() {
      const ident=await identity(code);
      if (closed) return;
      const options={secure:true,debug:0,config:{iceServers:[
        {urls:'stun:stun.l.google.com:19302'}, {urls:'stun:stun1.l.google.com:19302'}
      ]}};
      peer=host ? new root.Peer(ident.id,options) : new root.Peer(options);
      peer.on('error', e=>{
        if (!auth && (!host || !['peer-unavailable','webrtc'].includes(e.type))) {
          close(e.type === 'peer-unavailable'?'Code not found or expired. Use /ncradio for a new code.':'Pairing service unavailable. Check your connection.');
        }
      });
      peer.on('connection',conn=>host?attach(conn,ident):conn.close());
      peer.on('open',()=>{
        if (closed) return;
        if (host) run('code',code);
        else attach(peer.connect(ident.id,{reliable:true,serialization:'binary'}),ident);
      });
    }
    timer=setTimeout(()=>close(host?'Pairing code expired.':'No connection. Check the code and network.'),host?120000:25000);
    start().catch(e=>close(e.message || 'Pairing unavailable.'));
    return {send,close,disconnect(){send({type:'bye'});close('Disconnected.')}};
  }
  root.NCWire={host:cb=>link(true,null,cb),dial:(code,cb)=>link(false,code,cb),clean,valid};
})(globalThis);

