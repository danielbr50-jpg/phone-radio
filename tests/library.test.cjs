const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const ctx={TextEncoder,URL};ctx.globalThis=ctx;vm.createContext(ctx);
for(const name of ['core.js','library.js'])vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),ctx);
const {create}=ctx.NCLibrary,{demos}=ctx.NCA;
const plain=x=>JSON.parse(JSON.stringify(x));
const yt=(videoId,title=videoId)=>({kind:'youtube',videoId,title});
const a=yt('aaaaaaaaaaa','Alpha'),b=yt('bbbbbbbbbbb','Beta'),c=yt('ccccccccccc','Gamma');
const list=(name,tracks)=>({name,tracks});

test('one cached library retains car songs, history, playlists and demos after reopening unconnected',()=>{
  const lib=create(null,{});
  const car={builtin:[{kind:'local',id:'server-song',title:'Car song'}],saved:[a],recent:[b],playlists:[list('Car mix',[b,a])]};
  lib.receive(car,null,true);lib.record(demos[0]);
  const before=plain(lib.view()),reopened=create(lib.export(),{});
  assert.deepEqual(plain(reopened.view()),before);
  assert.deepEqual(before.demo.map(t=>t.title),['Oil, Blood & Concrete','Dead Asphalt','Dead Pulse']);
  assert.equal(before.recent[0].kind,'demo');
  assert.equal(before.builtin[0].title,'Car song');
});

test('old phone data merges with the car without sending demos to the server',()=>{
  const lib=create(null,{saved:[a,demos[1]],playlists:[list('Phone mix',[b]),list('Preview',[demos[0]])]});
  const car={saved:[c],playlists:[list('Car mix',[c])]};
  lib.receive(car,null,true);
  assert.deepEqual(new Set(lib.view().saved.map(t=>t.title)),new Set(['Alpha','Gamma','Dead Asphalt']));
  assert.equal(lib.view().playlists.length,3);
  const op=lib.next();assert.equal(op.cmd,'saveSong');assert.equal(op.body.videoId,a.videoId);
  lib.sent(op.id);
  const restored=create(lib.export(),{});assert.deepEqual(plain(restored.next()),plain(op));
  assert.equal(lib.receive({...car,saved:[a,c]},op).acknowledged,true);
  const next=lib.next();assert.equal(next.cmd,'savePlaylist');assert.equal(next.body.name,'Phone mix');
  lib.receive({...car,saved:[a,c],playlists:[...car.playlists,list('Phone mix',[b])]},next);
  assert.equal(lib.next(),null);assert.ok(lib.view().playlists.some(p=>p.name==='Preview'));
});

test('unconfirmed changes survive snapshots and offline removals do not resurrect',()=>{
  const lib=create(null,{});lib.receive({saved:[a]},null,true);
  lib.favourite(a,false);const op=lib.next();
  assert.equal(lib.view().saved.length,0);
  assert.equal(lib.receive({saved:[a]},op).acknowledged,false);
  assert.equal(lib.next().cmd,'removeSong');assert.equal(lib.view().saved.length,0);
  lib.receive({saved:[]},op);assert.equal(lib.next(),null);
  assert.equal(create(lib.export(),{}).view().saved.length,0);
});

test('acknowledging an old in-flight save never consumes a newer remove',()=>{
  const lib=create(null,{});lib.receive({},null,true);
  lib.favourite(a,true);lib.sent(lib.next().id);const old=plain(lib.next());
  lib.favourite(a,false);const latest=plain(lib.next());assert.notEqual(latest.id,old.id);
  lib.receive({saved:[a]},old);
  assert.deepEqual(plain(lib.next()),latest);assert.equal(lib.view().saved.length,0);
  lib.receive({saved:[]},latest);assert.equal(lib.next(),null);
});

test('concurrent playlist edits preserve the car version and a separate phone copy',()=>{
  const lib=create(null,{});lib.receive({playlists:[list('Drive',[a])]},null,true);
  lib.savePlaylist('Drive',[b]);
  const result=lib.receive({playlists:[list('Drive',[c])]},null,true);
  assert.equal(result.renamed.length,1);
  assert.deepEqual(plain(lib.view().playlists.find(p=>p.name==='Drive').tracks),[c]);
  assert.deepEqual(plain(lib.view().playlists.find(p=>p.name===result.renamed[0]).tracks),[b]);
  assert.equal(lib.next().body.name,result.renamed[0]);
});

test('unchanged remote playlists accept offline edits and retain track order',()=>{
  const lib=create(null,{});const car={playlists:[list('Drive',[a,b])]};lib.receive(car,null,true);
  lib.savePlaylist('Drive',[b,a]);lib.receive(car,null,true);
  const op=lib.next();assert.equal(op.body.name,'Drive');
  lib.receive({playlists:[list('Drive',[b,a])]},op);
  assert.deepEqual(plain(lib.view().playlists[0].tracks),[b,a]);assert.equal(lib.next(),null);
});

test('remote deletions are reflected locally after sync, without removing demo favourites',()=>{
  const lib=create(null,{});lib.receive({saved:[a],playlists:[list('Drive',[a])]},null,true);
  lib.favourite(demos[2],true);lib.receive({});
  assert.deepEqual(plain(lib.view().saved.map(t=>t.title)),['Dead Pulse']);
  assert.equal(lib.view().playlists.length,0);assert.equal(lib.next(),null);
});

test('demo and car playlists with matching names remain separate and safe',()=>{
  const lib=create(null,{playlists:[list('No Clearance',[demos[0]])]});
  const r=lib.receive({playlists:[list('No Clearance',[a])]},null,true);
  assert.equal(r.renamed.length,1);assert.equal(lib.view().playlists.length,2);
  assert.throws(()=>lib.savePlaylist('No Clearance',[a,demos[0]]),/separate playlist/);
  assert.equal(lib.next(),null);
});

test('playlist deletion queues until acknowledged; unsupported stored commands are ignored',()=>{
  const lib=create(null,{});lib.receive({playlists:[list('Drive',[a])]},null,true);lib.deletePlaylist('Drive');
  const data=plain(lib.export());data.pending.push({id:999,cmd:'play',body:{tracks:[a]}});
  const restored=create(data,{}),op=restored.next();assert.equal(op.cmd,'deletePlaylist');
  assert.equal(restored.view().playlists.length,0);restored.receive({},op);assert.equal(restored.next(),null);
});

test('adding and removing an unsent local item cannot delete an unrelated existing car item',()=>{
  const lib=create(null,{});
  lib.favourite(a,true);lib.favourite(a,false);
  lib.savePlaylist('Drive',[b]);lib.deletePlaylist('Drive');
  assert.equal(lib.next(),null);
  lib.receive({saved:[a],playlists:[list('Drive',[c])]},null,true);
  assert.equal(lib.view().saved.length,1);assert.deepEqual(plain(lib.view().playlists[0].tracks),[c]);
});

test('removing a playlist while its creation is in-flight still queues a server delete',()=>{
  const lib=create(null,{});lib.savePlaylist('Drive',[a]);lib.sent(lib.next().id);const old=plain(lib.next());
  lib.deletePlaylist('Drive');assert.equal(lib.next().cmd,'deletePlaylist');
  lib.receive({playlists:[list('Drive',[a])]},old);
  assert.equal(lib.view().playlists.length,0);assert.equal(lib.next().cmd,'deletePlaylist');
});

test('multiple quick edits retain the knowledge that a previous save was already sent',()=>{
  const lib=create(null,{});lib.favourite(a,true);lib.sent(lib.next().id);const old=plain(lib.next());
  lib.favourite({...a,title:'Updated title'},true);lib.favourite(a,false);
  assert.equal(lib.next().cmd,'removeSong');
  lib.receive({saved:[a]},old);assert.equal(lib.next().cmd,'removeSong');assert.equal(lib.view().saved.length,0);
});
