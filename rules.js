const leagueSlots = [["09:00", "1/1 FC", "1/2 FC", "2A FC", "2B FC"], ["09:16", "1/6 FC", "1/7 FC", "1/3 FC", "1/5 FC"], ["09:32", "1/6 FC", "2A FC", "1/2 FC", "1/5 FC"], ["09:48", "1/1 FC", "1/3 FC", "1/7 FC", "2B FC"], ["10:04", "1/1 FC", "1/5 FC", "1/6 FC", "2B FC"], ["10:20", "1/7 FC", "2A FC", "1/2 FC", "1/3 FC"], ["10:36", "1/5 FC", "2B FC", "1/1 FC", "1/6 FC"], ["10:52", "1/3 FC", "2A FC", "1/2 FC", "1/7 FC"], ["11:08", "1/3 FC", "2B FC", "1/1 FC", "1/7 FC"], ["11:24", "1/2 FC", "1/6 FC", "1/5 FC", "2A FC"], ["11:40", "1/2 FC", "2B FC", "1/1 FC", "2A FC"], ["11:56", "1/5 FC", "1/7 FC", "1/3 FC", "1/6 FC"], ["12:12", "1/2 FC", "2A FC", "1/1 FC", "2B FC"], ["12:28", "1/3 FC", "1/7 FC", "1/5 FC", "1/6 FC"]];
const Rules = (() => {
  'use strict';
  const advance = (time, amount) => {
    const [h,m] = time.split(':').map(Number), n = h*60+m+amount;
    return [Math.floor(n/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');
  };
  const fixtures = leagueSlots.flatMap(([time,a,b,c,d], i)=>[[a,b],[c,d]].map(([home,away],j)=>Object.freeze({
    id:'L'+(i*2+j+1), number:i*2+j+1, time, end:advance(time,13), court:j+1, home,away
  })));
  const teams = [...new Set(fixtures.flatMap(m=>[m.home,m.away]))].sort();
  const empty = () => ({scores:{},seed:[]});
  const validGoals = n=>Number.isInteger(n)&&n>=0&&n<=99;
  const validResult = (entry,ko=false) => {
    if(!entry || !validGoals(entry.h)||!validGoals(entry.a))return false;
    return ko&&entry.h===entry.a ? validGoals(entry.ph)&&validGoals(entry.pa)&&entry.ph!==entry.pa : !Object.hasOwn(entry,'ph')&&!Object.hasOwn(entry,'pa');
  };
  const compare = (a,b)=>b.points-a.points||b.gd-a.gd||b.gf-a.gf;
  const count = (state)=>fixtures.filter(m=>validResult(state.scores[m.id])).length;
  const seedIsValid = seed => Array.isArray(seed)&&seed.length===4&&new Set(seed).size===4&&seed.every(x=>teams.includes(x));
  const standings = (state) => {
    const data = Object.fromEntries(teams.map(team=>[team,{team,p:0,w:0,d:0,l:0,gf:0,ga:0,gd:0,points:0}]));
    for(const m of fixtures){
      const g=state.scores[m.id]; if(!validResult(g))continue;
      const a=data[m.home],b=data[m.away];
      a.gf+=g.h;a.ga+=g.a;b.gf+=g.a;b.ga+=g.h;a.p++;b.p++;
      if(g.h===g.a){a.d++;b.d++;}
      else if(g.h>g.a){a.w++;b.l++;}
      else{a.l++;b.w++;}
    }
    for(const x of Object.values(data)){x.points=x.w*3+x.d;x.gd=x.gf-x.ga;}
    const seeded = seedIsValid(state.seed) ? state.seed : [];
    const list=Object.values(data).sort((a,b)=>compare(a,b)||a.team.localeCompare(b.team));
    let rank=1;
    list.forEach((r,i)=>{ if(i===0||compare(list[i-1],r)!==0)rank=i+1;r.rank=r.p||count(state)?rank:null; });
    if(!seeded.length)return list;
    const top=seeded.map((name,i)=>({...data[name],rank:i+1}));
    let lowerRank=5;
    const lower=list.filter(r=>!seeded.includes(r.team));
    lower.forEach((r,i)=>{ if(i===0||compare(lower[i-1],r)!==0)lowerRank=i+5;r.rank=lowerRank; });
    return [...top,...lower];
  };
  const seedOptions = (state) => {
    const rows=standings({...state,seed:[]});
    return rows.slice(0,4).map(row=>rows.filter(r=>compare(row,r)===0).map(x=>x.team));
  };
  function winner(m,g){
    if(!m.home||!m.away||!validResult(g,true))return null;
    return (g.h===g.a?g.ph>g.pa:g.h>g.a)?m.home:m.away;
  }
  function bracket(state){
    const [one,two,three,four]=seedIsValid(state.seed)?state.seed:[];
    const s1={id:'SF1',label:'Separuh akhir 1',court:1,time:'12:55',end:'13:08',home:one,away:four,hintH:'No. 1',hintA:'No. 4'};
    const s2={id:'SF2',label:'Separuh akhir 2',court:2,time:'12:55',end:'13:08',home:two,away:three,hintH:'No. 2',hintA:'No. 3'};
    return [s1,s2,{id:'F',label:'Final',court:1,time:'13:20',end:'13:33',
        home:winner(s1,state.scores.SF1),away:winner(s2,state.scores.SF2),hintH:'Pemenang SF1',hintA:'Pemenang SF2'}];
  }
  function impact(state,id,next){
    if(id[0]==='L')return Boolean(state.seed.length);
    if(id==='SF1'||id==='SF2'){
      const m=bracket(state).find(item=>item.id===id);
      return Boolean(state.scores.F && winner(m,state.scores[id])!==winner(m,next));
    }
    return false;
  }
  function revise(state,id,next){
    const changed=impact(state,id,next);
    const data = {scores:{...state.scores},seed:[...state.seed]};
    if(next)data.scores[id]=next;else delete data.scores[id];
    if(changed && id[0]==='L'){
      for(const key of ['SF1','SF2','F'])delete data.scores[key];
      data.seed=[];
    }else if(changed)delete data.scores.F;
    return data;
  }
  return Object.freeze({teams:Object.freeze(teams),fixtures:Object.freeze(fixtures),empty,validGoals,validResult,count,standings,seedOptions,seedIsValid,bracket,winner,impact,revise});
})();
if(typeof module!=='undefined')module.exports=Rules;
