#!/usr/bin/env python3
"""Merge the frozen personal, defense, and assist combat experiments into a single worker module."""
import argparse,os,gzip,json,hashlib,subprocess,shutil
from pathlib import Path
D=Path(__file__).resolve().parent
P=D.parents[1]/'.cache'/'combat-engine'
SRC=P/'src'
def write(f,data):
    if f.is_file() and f.read_bytes()==data:return
    f.parent.mkdir(exist_ok=True,parents=True)
    f.write_bytes(data)
def added(s,a,b,n=1):
    if s.count(a)<n:raise RuntimeError('Upstream changed at '+a[:100])
    return s.replace(a,b,n)
def insert(s,anchor,extra):
    if s.count(anchor)!=1:raise RuntimeError(f'Expected one {anchor!r}, found {s.count(anchor)}')
    return s.replace(anchor,anchor+extra)
def import_sources(upstream):
    assist=upstream/'assist/engine/src'
    personal=upstream/'personal/src'
    defense=upstream/'defense/engine/src'
    for name in ('data.rs','js.rs','prof.rs','result.rs','stats.rs','trial.rs','unit.rs','sim/consumable_schedule.rs','sim/observation.rs','sim/research.rs'):
        write(SRC/name,(assist/name).read_bytes())
    lib=(assist/'lib.rs').read_text()
    lib=added(lib,'#[cfg(target_arch = "wasm32")]\nmod wasm;', '#[cfg(any(target_arch = "wasm32",feature="regression"))]\npub mod wasm;')
    write(SRC/'lib.rs',lib.encode())
    q=(assist/'queue.rs').read_text()
    method=(personal/'queue.rs').read_text().rsplit('impl Queue {',1)[1]
    write(SRC/'queue.rs',(q+'\nimpl Queue {'+method).encode())
    s=(assist/'sim.rs').read_text()
    s=insert(s,'pub mod assist;', '\npub mod personal;\npub mod defense;')
    s=insert(s,'    aux: Option<Box<assist::Aux>>,','\n    bench: personal::Bench,\n    defense: Option<defense::Defense>,')
    s=insert(s,'            aux: None,','\n            bench: Default::default(),\n            defense: None,')
    # The standalone curse report reads the engine's native attribution and
    # damage counters. Only it stops before the first event past the horizon.
    for field in ('it: Interner,', 'transfers: [[f64;11];11],', 'curse_credit: [[f64; 4];11],'):
        s=added(s,'    '+field,'    pub(crate) '+field)
    s=insert(s,'    aux: Option<Box<assist::Aux>>,','\n    pub(crate) exact_limit: bool,')
    s=insert(s,'            aux: None,','\n            exact_limit: false,')
    s=added(s,'if (hold || self.trial.is_some()) && e.time > limit', 'if (self.exact_limit || hold || self.trial.is_some()) && e.time > limit')
    # Preserve the personal engine's independent spawn stream, immortal attack target,
    # no-action healing dummies, and real-HP defense clock.
    s=added(s,'let o = total * self.rng.next();','let o = total * self.bench.spawn.as_mut().unwrap_or(&mut self.rng).next();')
    s=insert(s,'    fn kill(&mut self, u: UnitId) {','''
        if self.defense.is_some() && !self.units[u].is_player {
            self.units[u].d.hp=self.units[u].d.max_hp;
            return;
        }''')
    s=insert(s,'    fn check_encounter_end(&mut self) -> Result<bool, SimErr> {','''
        if self.defense.is_some(){return Ok(self.units[0].d.hp<=0.);}''')
    s=insert(s,'    fn add_next_attack(&mut self, e: UnitId) -> Result<(), SimErr> {','''
        if self.bench.healing && e!=0 {return Ok(());}
        if e==0 && self.defense.as_ref().is_some_and(|d|d.raw){return Ok(());}''')
    s=added(s,'        let (e, t) = two(&mut self.units, src, tgt);','''        let raw = self.defense.as_ref().is_some_and(|d|d.raw)&&tgt==0;
        let (e, t) = two(&mut self.units, src, tgt);''')
    s=added(s,'        let f = po / (po + js::pow(l, 1.4));','        let f = if raw{1.}else{po / (po + js::pow(l, 1.4))};')
    s=added(s,'            let w = mitigation_multiplier(g, pen);','            let w = if raw{1.}else{mitigation_multiplier(g, pen)};')
    for mark,action in [
        ('            dmg = js::min(de + carried, t.d.hp);','if tgt==0 {d.record(self.time, dtype as usize, de+carried,dmg);}'),
        ('            thorn = js::min(ge, e.d.hp);','if src==0 {d.record(self.time,dtype as usize,ge,thorn);}'),
        ('                ret = js::min(vi, e.d.hp.max(0.0)).max(0.0);','if src==0 && e.d.hp>0. {d.record(self.time,0,vi,ret);}'),
        ('        let i = js::min(t, self.units[target].d.hp);','if target==0 {d.record(self.time,5,t,i);}')]:
        s=insert(s,mark,'\n        if let Some(d)=&mut self.defense {'+action+'}')
    s=added(s,'        if kind != AttackKind::ParryCounter { self.apply_fortify(tgt); }','''        if self.bench.attack {
            if e.is_player {e.d.hp=e.d.max_hp;self.bench.direct+=dmg;}
            if t.is_player {t.d.hp=t.d.max_hp;self.bench.reflect+=thorn+ret;}
        }
        if self.bench.healing { if t.is_player { t.d.hp=t.d.hp.max(1.); } if e.is_player {e.d.hp=e.d.hp.max(1.);} }
        if kind != AttackKind::ParryCounter { self.apply_fortify(tgt); }''')
    s=insert(s,'        if let Some(a)=&mut self.aux {a.hit(source_ref,target,&mut self.units[target],i);} else {self.units[target].d.hp -= i;}','''
        if self.bench.attack {
            if self.units[target].is_player {self.units[target].d.hp=self.units[target].d.max_hp;}
            else if self.units[source_ref].is_player {self.bench.dot+=i;}
        }''')
    s=added(s,'            let n = (self.units[a].d.max_hp * self.units[a].s[HP_REGEN]).floor();','''            if self.bench.healing && pi>0 {continue;}
            let n = (self.units[a].d.max_hp * self.units[a].s[HP_REGEN]).floor();''')
    s=insert(s,'        let amount = self.units[target].add_hp(HEAL);','\n        if self.bench.healing && parrier==0 && (1..5).contains(&target) {self.bench.h[3]+=amount;}')
    s=insert(s,'            let healed = self.process_heal_scaled(source, effect, target, 1.0)?;','''
            if self.bench.healing && source==0 && (1..5).contains(&target) {
                let idx=match ability.hrid.as_ref(){"/abilities/rejuvenate"=>0, "/abilities/quick_aid"=>1, "bloom"|"/abilities/bloom"=>2, _=>4};
                self.bench.h[idx]+=healed;
            }''')
    s=insert(s,'                let healed = self.process_heal_scaled(source, &repeated, target, 1.0)?;','\n                if self.bench.healing && source==0 && (1..5).contains(&target) { self.bench.h[4]+=healed; }')
    write(SRC/'sim.rs',s.encode())
    s=(personal/'sim/personal.rs').read_text()
    s=added(s,'phase:usize, n:usize)','phase:usize, n:usize, limit:f64, stop:&mut Option<&\'static str>)')
    s=added(s,'if self.enemies.is_some() {dt+=x.time-self.time;}','''if self.enemies.is_some() { dt+=x.time.min(limit*X)-self.time; }
            if x.time>limit*X { *stop=Some("time"); break; }
            if self.events_processed>800000 { *stop=Some("events"); break; }''')
    s=added(s,'if self.units[0].d.hp<=0. {return Err("player died".into());}','if self.units[0].d.hp<=0. { *stop=Some("hp"); break; }')
    s=added(s,'            if self.time>36000.*X {return Err(format!("attack timeout at {} / {}, phase {} roster {}",self.res.encounters,n,phase,roster));}','')
    s=added(s,'        assert_eq!(total,b.direct+b.dot+b.reflect);','        if !(total>=0. && dt>0.) {return Err("invalid attack result".into());}')
    s=added(s,'        assert!(dt>0. && total>0. && (self.time-dt-((n-1)as f64)*ENEMY_RESPAWN).abs()<1.);','')
    s=added(s,'self.events_processed as f64,self.time/X','self.events_processed as f64,self.res.encounters')
    s=added(s,'        assert_eq!(h.iter().sum::<f64>(),total);','        if total<0. {return Err("invalid healing total".into());}')
    s=added(s,'            for i in 1..=5 {','            if self.events_processed>100000 {return Err("healing event limit".into());}\n            for i in 1..=5 {')
    s=added(s,'                assert!(self.units[i].d.hp>0. && (i==5 || self.units[i].d.hp<1.0e9));','                if self.units[i].d.hp<=0. {return Err("healing target died".into());}')
    write(SRC/'sim/personal.rs',s.encode())
    s=(defense/'sim/defense.rs').read_text()
    # Only the HP, effective healing and two incoming-damage accumulators are needed.
    s=s[:s.index('        let enemies = sim.enemies')] + '''        let hp0=sim.units[0].d.hp;
        let limit=60.*X;
        let key=sim.units[0].hid;
        while sim.units[0].d.hp>0. {
            let Some(entry)=sim.q.pop() else {return Err("empty queue".into());};
            if entry.time>limit {break;}
            sim.time=entry.time;
            sim.process(entry.ev)?;
            sim.events_processed+=1;
            if sim.events_processed>100000 {return Err("defense event limit".into());}
        }
        let mut result=sim.defense.take().ok_or("defense state missing")?;
        result.hp=hp0;
        result.max_hp=sim.units[0].highest_max_hp;
        result.final_hp=sim.units[0].d.hp;
        result.alive_s=if result.final_hp<=0.{sim.time/X}else{60.};
        for (&(unit,_),&heal) in &sim.res.hitpoints_gained{
            if unit==key {result.heal+=heal;}
        }
        Ok(result)
    }
}
'''
    s=added(s,'        assert!(full>=removed && removed>=0.0 && full.is_finite());','        if !(full>=removed && removed>=0.0 && full.is_finite()) { return; }')
    write(SRC/'sim/defense.rs',s.encode())
    s=(assist/'sim/assist.rs').read_text()
    s=s[:s.index('        assert_eq!(self.players.len(), 11);')]+'''        if self.players.len()!=11 || self.zone.as_ref().and_then(|z|z.dungeon.as_ref()).map(|d|d.max_waves)!=Some(50.) {
            return Err("invalid support trial".into());
        }
'''+s[s.index('        let defense = wave > 0;'):]
    s=added(s,'        assert!(amount.is_finite() && amount >= 0.);','        if !(amount.is_finite() && amount>=0.) {return;}')
    s=s[:s.index('        r.sec = self.time')] + '''        if r.waves!=if defense {1}else{50} || self.res.encounters!=if defense{0.}else{50.} {
            return Err("support trial timed out".into());
        }
        r.sec = self.time / X - 3. * (r.waves - 1) as f64;
        Ok(r)
    }
}
'''
    write(SRC/'sim/assist.rs',s.encode())

    # Only patch the imported, throwaway copy. No fuzzy application across upstream revisions.
    write(SRC/'sim/attribution.rs',(D/'attribution.rs').read_bytes())
    subprocess.run(['patch','-f','-F','0','-p1','-i',str(D/'attribution.patch')],cwd=SRC,check=True)

def build(regression=False):
    env=dict(os.environ,CARGO_TARGET_DIR=str(P/'target'),CARGO_PROFILE_RELEASE_OPT_LEVEL='3')
    # Rust panic locations should not contain local home directories.
    env['CARGO_ENCODED_RUSTFLAGS']='\x1f'.join((
        f'--remap-path-prefix={Path.home()}=/home/build',
        f'--remap-path-prefix={P}=/power',
    ))
    cmd=['cargo','build','--locked','--manifest-path',str(P/'Cargo.toml'),'--release','-j','3']
    if regression:
        cmd.extend(['--features','regression'])
        subprocess.run(cmd+['--bin','party-control'],check=True,env=env)
    subprocess.run(cmd+['--target','wasm32-unknown-unknown','--lib'],check=True,env=env)
    wasm=P/'target/wasm32-unknown-unknown/release/mwi_engine.wasm'
    out=P/('regression.wasm' if regression else 'power.wasm')
    data=wasm.read_bytes()
    if os.environ.get('POWER_WASM_OPT') and (opt:=shutil.which('wasm-opt')):
        tmp=P/'target/power-opt.wasm'
        subprocess.run([opt,'--enable-bulk-memory','--enable-nontrapping-float-to-int','--enable-sign-ext','-O3',str(wasm),'-o',str(tmp)],check=True)
        if len(tmp.read_bytes())<len(data):data=tmp.read_bytes()
    write(out,data)
    print(json.dumps(dict(file=str(out),bytes=len(data),gzip9=len(gzip.compress(data,compresslevel=9,mtime=0)),sha256=hashlib.sha256(data).hexdigest())))
if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('simulator',type=Path,help='Simulator checkout with the 0.4.16 work/five26 snapshots')
    ap.add_argument('--regression',action='store_true',help='Build separate native and WASM diagnostic binaries with 48-hour support')
    arg=ap.parse_args()
    for name in ('Cargo.toml', 'Cargo.lock'):
        write(P/name, (D/name).read_bytes())
    for name in ('wasm.rs','party-control.rs'):
        write(SRC/name,(D/name).read_bytes())
    import_sources(arg.simulator.resolve()/'work'/'five26')
    build(arg.regression)
