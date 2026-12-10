(() => {
  'use strict';
  const q = id => document.getElementById(id);
  const cfg=window.SENYUMIA_CONFIG||{};
  const ADMIN_USERNAME = "admin";
  const adminEmail = String(cfg.adminEmail || "").trim().toLowerCase();
  const emailConfigured = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) && !/\.(example|test|invalid|localhost)$/.test(adminEmail) && !/@example\.(com|net|org)$/.test(adminEmail);
  const configured=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfg.projectUrl||'') && /^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey||'');
  const boardPath='/rest/v1/senyumia_board?id=eq.1&select=revision,updated_at,payload';
  let state=Rules.empty(),revision=-1,session=null,loading=false,writing=false,editor=null,seedEditor=null,sessionTimer;
  function node(tag,txt,klass){
    const n=document.createElement(tag);
    if(txt!==undefined)n.textContent=txt;
    if(klass)n.className=klass;
    return n;
  }
  function error(id,msg){
    q(id).textContent=msg||'';q(id).hidden=!msg;
  }
  const active=()=>Boolean(session && Date.now()<session.until);
  function setSession(value){
    session=value;
    clearTimeout(sessionTimer);
    if(session)sessionTimer=setTimeout(()=>{setSession(null);q('syncStatus').textContent='Sesi admin tamat. Log masuk semula untuk menyimpan skor.';},Math.max(0,session.until-Date.now()));
    render();
  }
  async function request(path,{method='GET',payload,token,headers={}}={}){
    if(!configured)throw Error('Konfigurasi belum lengkap.');
    const h={apikey:cfg.publishableKey,...headers};
    if(token)h.Authorization='Bearer '+token;
    if(payload!==undefined)h['Content-Type']='application/json';
    const res=await fetch(cfg.projectUrl+path,{method,headers:h,cache:'no-store',signal:AbortSignal.timeout(12000),
      body:payload===undefined?undefined:JSON.stringify(payload)});
    if(!res.ok){
      const e=new Error('Permintaan gagal.');e.status=res.status;
      if(path.startsWith('/auth/')){try{const b=await res.json();e.code=b.code||b.error_code;}catch{}}
      throw e;
    }
    if(res.status===204)return null;
    return res.json();
  }
  function accept(rows){
    if(!Array.isArray(rows)||rows.length!==1||!Number.isInteger(rows[0].revision)||
      !rows[0].payload||!rows[0].payload.scores||!Array.isArray(rows[0].payload.seed))throw Error('Papan skor tidak dijumpai.');
    const row=rows[0];
    if(row.revision>revision){revision=row.revision;state=row.payload;render();}
  }
  const timeNow=()=>new Intl.DateTimeFormat('ms-MY',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date());
  async function refresh(){
    if(!configured||loading)return;
    loading=true;q('refresh').disabled=true;
    try {
      accept(await request(boardPath));
      q('syncStatus').textContent='Skor disemak '+timeNow()+' MYT. Semakan automatik setiap 20 saat.';
    }catch{
      q('syncStatus').textContent=revision>=0?'Sambungan terganggu. Skor terakhir masih dipaparkan.':'Skor langsung belum dapat dimuatkan. Jadual masih boleh dilihat.';
    }finally{loading=false;q('refresh').disabled=false;}
  }
  async function save(payload,expected){
    if(!active())throw Error('Sesi admin tamat. Log masuk semula.');
    if(expected!==revision)throw Error('Skor telah dikemas kini. Tutup borang ini dan buka semula untuk menyemak versi terkini.');
    if(writing)throw Error('Simpanan sedang berjalan.');
    writing=true;
    try{
      let rows;
      try{
        rows=await request(boardPath+'&revision=eq.'+expected,{method:'PATCH',token:session.token,payload:{payload},headers:{Prefer:'return=representation'}});
      }catch(e){
        if(e.status===401||e.status===403){setSession(null);throw Error('Akses simpan ditolak. Semak akses admin dan log masuk semula.');}
        await refresh();
        throw Error('Simpanan tidak dapat disahkan. Semak skor terkini sebelum cuba lagi.');
      }
      if(!Array.isArray(rows)||rows.length!==1){
        await refresh();
        throw Error('Simpanan tidak dibuat. Mungkin versi sudah berubah atau akses admin telah ditarik balik. Tutup borang dan semak skor terkini.');
      }
      accept(rows);
      q('syncStatus').textContent='Perubahan disimpan pada '+timeNow()+' MYT.';
    }finally{writing=false;}
  }
  function card(f,ko){
    const g=state.scores[f.id], recorded=Rules.validResult(g,ko);
    const home=f.home||f.hintH,away=f.away||f.hintA;
    const w=ko?Rules.winner(f,g):null;
    const container=node('article',undefined,'match');
    container.dataset.game=f.id;
    const top=node('div',undefined,'match-top');
    top.append(node('strong',ko?f.label:'Perlawanan '+f.number),node('span',f.time+'–'+f.end+' · Court '+f.court));
    const teams=node('div',undefined,'teams'),score=node('span',recorded?g.h+'–'+g.a:'lwn','score');
    teams.append(node('span',home,w===home?'winner':undefined),score,node('span',away,w===away?'winner':undefined));
    const end=node('div',undefined,'match-bottom');
    const desc=recorded?(ko?(g.h===g.a?'Penalti '+g.ph+'–'+g.pa+' · '+w+' menang':w+' menang'):'Keputusan direkod'):'Belum ada skor';
    end.append(node('span',desc));
    if(active()&&revision>=0&&f.home&&f.away){
      const b=node('button',recorded?'Edit skor':'Catat skor','outline');b.type='button';
      b.setAttribute('aria-label',(recorded?'Edit skor ':'Catat skor ')+home+' lwn '+away);
      b.addEventListener('click',()=>openScore(f,ko));end.append(b);
    }
    container.append(top,teams,end);return container;
  }
  function renderFixtures(){
    const sel=q('team').value,court=q('court').value,status=q('matchStatus').value;
    const rows=Rules.fixtures.filter(m=>(!sel||[m.home,m.away].includes(sel))&&(!court||m.court===Number(court))
      &&(!status||Boolean(state.scores[m.id])===(status==='recorded')));
    q('filterCount').textContent=rows.length+' daripada 28 perlawanan';
    q('fixtures').replaceChildren(...(rows.length?rows.map(x=>card(x,false)):[node('p','Tiada perlawanan untuk pilihan ini.','footnote')]));
  }
  function render(){
    const n=Rules.count(state), seeded=Rules.seedIsValid(state.seed);
    q('leagueCount').textContent=n+' / 28';
    q('leagueState').textContent=seeded?'Empat teratas disahkan':n===28?'Liga lengkap':n?'Sedang berlangsung':'Belum ada skor';
    q('standings').replaceChildren(...Rules.standings(state).map(r=>{
      const tr=node('tr',undefined,seeded&&r.rank<=4?'seeded':undefined);
      for(const val of [r.rank??'–',r.team,r.points,r.p,r.gd>0?'+'+r.gd:r.gd,r.w,r.d,r.l,r.gf,r.ga])tr.append(node('td',val));
      return tr;
    }));
    renderFixtures();
    q('bracket').replaceChildren(...Rules.bracket(state).map(x=>card(x,true)));
    q('seedHelp').textContent=seeded?'Empat tempat teratas telah disahkan oleh urusetia.':n===28?
      'Liga lengkap. Menunggu urusetia sahkan empat tempat teratas.':'Pasangan separuh akhir akan dipaparkan selepas liga lengkap dan disahkan.';
    q('seedBtn').hidden=!(active()&&n===28&&!seeded);
    q('account').hidden=!configured;q('account').textContent=active()?'Log keluar admin':'Log masuk admin';
    q('refresh').hidden=!configured;
  }
  for(const t of Rules.teams){const opt=node('option',t);opt.value=t;q('team').append(opt);}
  for(const id of ['team','court','matchStatus'])q(id).addEventListener('change',renderFixtures);
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
  q('refresh').addEventListener('click',refresh);
  q('account').addEventListener('click',()=>{
    if(active()){setSession(null);return;}
    q('loginForm').reset();error('loginError');q('loginDialog').showModal();
  });
  q('loginForm').addEventListener('submit',async ev=>{
    ev.preventDefault();
    const form=ev.currentTarget,b=form.querySelector('[type=submit]');
    if(b.disabled)return;
    b.disabled=true;error('loginError');
    try{
      const fields=new FormData(form), username=String(fields.get('username')).trim().toLowerCase(), password=String(fields.get('password'));
      if(username!==ADMIN_USERNAME){error('loginError','Nama pengguna atau kata laluan tidak betul.');return;}
      if(!emailConfigured){error('loginError','Tetapkan adminEmail kepada alamat akaun Supabase yang sah dalam config.js.');return;}
      const result=await request('/auth/v1/token?grant_type=password',{method:'POST',payload:{email:adminEmail,password}});
      if(typeof result.access_token!=='string'||!Number.isFinite(result.expires_in)||result.expires_in<=0)throw Error();
      const access=await request('/rest/v1/senyumia_admins?select=user_id&limit=1',{token:result.access_token});
      if(!q('loginDialog').open)return;
      if(!Array.isArray(access)||access.length!==1){
        error('loginError','Akaun ini tidak tersenarai sebagai admin.');return;
      }
      setSession({token:result.access_token,until:Date.now()+Math.max(0,result.expires_in-15)*1000});
      q('loginDialog').close();await refresh();
    }catch(e){
      const info={
        email_address_invalid:'Alamat akaun ditolak oleh Supabase. Semak adminEmail dalam config.js.',
        email_not_confirmed:'Akaun admin belum disahkan dalam Supabase Authentication.',
        invalid_credentials:'Semak kata laluan akaun Supabase yang sepadan dengan adminEmail.',
        email_provider_disabled:'Log masuk e-mel belum diaktifkan dalam Supabase.',
        user_banned:'Akaun ini disekat dalam Supabase.'
      };
      error('loginError',Object.hasOwn(info,e.code)?info[e.code]:e.status===429?
        'Terlalu banyak cubaan. Tunggu beberapa minit sebelum cuba lagi.':
        'Log masuk gagal. Semak tetapan Supabase dan cuba lagi.');
    }
    finally{form.elements.password.value='';b.disabled=false;}
  });
  function openScore(match,ko){
    if(!active())return;
    editor={match,ko,rev:revision};
    const form=q('scoreForm'), g=state.scores[match.id]||{};
    form.reset();error('scoreError');
    q('homeLabel').textContent=match.home;q('awayLabel').textContent=match.away;
    q('scoreMeta').textContent=(ko?match.label:'Perlawanan '+match.number)+' · '+match.time+' · Court '+match.court;
    for(const [name,value] of Object.entries({home:g.h,away:g.a,penHome:g.ph,penAway:g.pa}))form.elements[name].value=value??'';
    q('eraseScore').hidden=!Object.hasOwn(state.scores,match.id);showPens();q('scoreDialog').showModal();
  }
  function showPens(){
    const f=q('scoreForm').elements,h=f.home.valueAsNumber,a=f.away.valueAsNumber;
    const show=Boolean(editor?.ko&&Rules.validGoals(h)&&h===a);
    q('pens').hidden=!show;f.penHome.required=show;f.penAway.required=show;
  }
  q('scoreForm').addEventListener('input',showPens);
  async function applyScore(remove){
    if(!editor||writing)return;
    const form=q('scoreForm'), f=form.elements, id=editor.match.id, rev=editor.rev;
    error('scoreError');
    if(revision!==rev){error('scoreError','Data berubah. Tutup borang dan buka semula untuk semak skor terkini.');return;}
    let next=null;
    if(!remove){
      next={h:f.home.valueAsNumber,a:f.away.valueAsNumber};
      if(editor.ko&&next.h===next.a){next.ph=f.penHome.valueAsNumber;next.pa=f.penAway.valueAsNumber;}
      if(!Rules.validResult(next,editor.ko)){error('scoreError','Masukkan skor sah. Keputusan penalti tidak boleh seri.');return;}
      const old=state.scores[id];
      if(old && old.h===next.h && old.a===next.a && old.ph===next.ph && old.pa===next.pa){q('scoreDialog').close();return;}
    }
    const impact=Rules.impact(state,id,next);
    if(impact&&!window.confirm(id[0]==='L'?'Perubahan ini membatalkan pengesahan empat teratas dan memadam skor kalah mati yang sudah direkod. Teruskan?':'Pemenang berubah. Ini akan memadam skor final yang sudah direkod. Teruskan?'))return;
    if(remove&&!impact&&!window.confirm('Padam skor perlawanan ini?'))return;
    const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
    try{await save(Rules.revise(state,id,next),rev);q('scoreDialog').close();}
    catch(e){error('scoreError',e.message);}
    finally{buttons.forEach(b=>b.disabled=false);}
  }
  q('scoreForm').addEventListener('submit',e=>{e.preventDefault();void applyScore(false);});
  q('eraseScore').addEventListener('click',()=>applyScore(true));
  q('seedBtn').addEventListener('click',()=>{
    if(!active()||Rules.count(state)!==28||state.seed.length)return;
    const options=Rules.seedOptions(state);
    seedEditor={rev:revision,options};error('seedError');
    q('seedFields').replaceChildren(...options.map((pool,i)=>{
      const label=node('label','No. '+(i+1)),select=node('select');select.name='seed'+i;select.required=true;
      const prompt=node('option','Pilih pasukan');prompt.value='';select.append(prompt);
      for(const team of pool){const opt=node('option',team);opt.value=team;select.append(opt);}
      if(pool.length===1)select.value=pool[0];
      label.append(select);return label;
    }));
    q('seedDialog').showModal();
  });
  q('seedForm').addEventListener('submit',async e=>{
    e.preventDefault();
    const form=e.currentTarget,b=form.querySelector('[type=submit]');
    if(!seedEditor||b.disabled)return;
    const values=new FormData(form),seed=Array.from({length:4},(_,i)=>values.get('seed'+i));
    if(!Rules.seedIsValid(seed)||seed.some((t,i)=>!seedEditor.options[i].includes(t))){
      error('seedError','Pilih empat pasukan berbeza mengikut kedudukan liga.');return;
    }
    b.disabled=true;
    try{await save({...state,seed},seedEditor.rev);q('seedDialog').close();}
    catch(err){error('seedError',err.message);}
    finally{b.disabled=false;}
  });
  render();
  if(!configured){q('syncStatus').textContent='Pratonton jadual. Sambungkan Supabase untuk log masuk admin dan skor langsung.';return;}
  void refresh();
  setInterval(()=>{if(!document.hidden)void refresh();},20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
})();
