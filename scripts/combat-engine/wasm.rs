//! Browser raw power ratios. A worker owns a single game catalog. All pointers
//! refer to registered byte vectors, so malformed incoming pointers are safe.
use crate::{data::GameData,sim::Sim};
use serde_json::{json,Value};
use std::cell::RefCell;

const NAMES: [&str;5]=["golem_cave","twilight_zone","infernal_abyss","dragon_planet","constellation_temple"];
const MODES:[&str;5]=["attack","heal","defense","assistAttack","assistDefense"];
const AUX_HP:f64=99_999_999_999_999.;
type Answer=Result<Value,String>;
struct Work {gd:GameData,frames:Value,allies:Value,player:Value}
thread_local! {
    static INSTANCE:RefCell<Option<Work>>=const{RefCell::new(None)};
    static BUFFERS:RefCell<Vec<Vec<u8>>>=const{RefCell::new(Vec::new())};
}
fn keep(mut b:Vec<u8>)->*mut u8 {
    BUFFERS.with(|storage|{
        let mut v=storage.borrow_mut();
        if v.len()>=16{return std::ptr::null_mut();}
        let ptr=b.as_mut_ptr();
        v.push(b);
        ptr
    })
}
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn alloc(len:usize)->*mut u8 {
    if len==0 || len>16*1024*1024{return std::ptr::null_mut();}
    keep(vec![0;len])
}
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn free(ptr:*const u8) {
    BUFFERS.with(|storage|{
        let mut v=storage.borrow_mut();
        if let Some(i)=v.iter().position(|b|b.as_ptr()==ptr){v.swap_remove(i);}
    });
}
fn request(ptr:*const u8,len:usize)->Answer {
    BUFFERS.with(|storage|{
        let v=storage.borrow();
        let bytes=v.iter().find(|a|a.as_ptr()==ptr && a.len()==len).ok_or("unknown input buffer")?;
        serde_json::from_slice(bytes).map_err(|e|e.to_string())
    })
}
fn send(answer:Answer)->*mut u8 {
    let mut b=vec![0u8;4];
    let x=answer.unwrap_or_else(|e|json!({"error":e}));
    if serde_json::to_writer(&mut b,&x).is_err(){return std::ptr::null_mut();}
    let n=(b.len()-4)as u32;
    b[..4].copy_from_slice(&n.to_le_bytes());
    keep(b)
}
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn init(ptr:*const u8,len:usize)->*mut u8 {
    send(request(ptr,len).and_then(|v|{
        let gd=GameData::from_json(v.get("gameData").unwrap_or(&v))?;
        INSTANCE.with(|c|*c.borrow_mut()=Some(Work{gd,frames:v["frames"].clone(),allies:v["allies"].clone(),player:v["player"].clone()}));
        Ok(json!({"ok":true}))
    }))
}
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn run(ptr:*const u8,len:usize)->*mut u8 {
    send(request(ptr,len).and_then(|v|INSTANCE.with(|c|{
        let mut store=c.borrow_mut();
        let task=store.as_mut().ok_or("initialize first")?;
        task.run(&v)
    })))
}
fn mix(mut k:u32)->u32 {
    k^=k>>16;k=k.wrapping_mul(0x7feb352d);k^=k>>15;k=k.wrapping_mul(0x846ca68b);k^(k>>16)
}
fn phase(b:usize,m:usize)->usize {
    let mut x=(b*4+m+891221)as u64;
    x=(x^(x>>30)).wrapping_mul(0xbf58476d1ce4e5b9);
    x=(x^(x>>27)).wrapping_mul(0x94d049bb133111eb);
    ((x^(x>>31))%10)as usize
}
fn defense_seed(ix:usize)->u32 {
    let rank=(ix as u32).wrapping_mul(31937).wrapping_add(87129)&131071;
    rank.wrapping_mul(32768).wrapping_mul(1831565813).wrapping_add(709420127)
}
fn natural(v:&Value,key:&str,fallback:usize,cap:usize)->Result<usize,String> {
    if let Some(x)=v.get(key){
        let n=x.as_u64().ok_or("expected integer")?;
        if n>cap as u64{return Err("batch range too large".into())}
        Ok(n as usize)
    }else{Ok(fallback)}
}
fn actor(v:&Value,pos:usize)->Answer{
    if !v.is_object() || !v["equipStats"].is_object() || v["levels"].as_array().map(Vec::len)!=Some(7) {return Err("expected compiled player".into());}
    let mut p=v.clone();p["hrid"]=json!(format!("player{}",pos+1));
    if !(1e6..=1e14).contains(&p["attackInterval"].as_f64().unwrap_or(0.)){return Err("invalid attack interval".into());}
    if p["abilities"].is_null(){p["abilities"]=json!([]);}
    let slots=p["abilities"].as_array_mut().ok_or("expected ability array")?;
    if slots.len()>5{return Err("too many abilities".into());}
    slots.resize(5,Value::Null);
    for a in slots.iter(){
        if !a.is_null() && (!a["hrid"].is_string() || !a["triggers"].is_array()){return Err("invalid compiled skill".into());}
    }
    if p.get("debuffOnLevelGap").is_none(){p["debuffOnLevelGap"]=json!(0.);}
    Ok(p)
}
fn frame(frames:&Value,m:usize,players:Vec<Value>)->Answer{
    let mut sc=if frames.is_array(){frames[m].clone()}else{frames[NAMES[m]].clone()};
    let info=&sc["zone"]["combatZoneInfo"];
    let dungeon=m==4;
    if info["isDungeon"].as_bool()!=Some(dungeon) || (dungeon && info["dungeonInfo"]["maxWaves"].as_f64()!=Some(50.)) ||
        (!dungeon && info["fightInfo"]["battlesPerBoss"].as_f64()!=Some(10.)) { return Err(format!("invalid frame {}",NAMES[m])); }
    if dungeon {
        let spawns=info["dungeonInfo"]["randomSpawnInfoMap"].as_object().ok_or("missing dungeon spawns")?;
        if spawns.keys().any(|k|k.parse::<u64>().is_err()){return Err("invalid dungeon key".into());}
    }
    sc["players"]=Value::Array(players);
    sc["observeWeapons"]=json!(false);
    sc["enableHpMpVisualization"]=json!(false);
    sc["traceLimit"]=json!(0);
    Ok(sc)
}
fn dummy(p:&Value)->Answer {
    let mut x=p.clone();
    for (k,v) in x["equipStats"].as_object_mut().ok_or("equipment missing")? {
        if !matches!(k.as_str(),"stabEvasion"|"slashEvasion"|"smashEvasion"|"rangedEvasion"|"magicEvasion"|"armor"|"waterResistance"|"natureResistance"|"fireResistance"|"dragonbreathResistance"|"damageTaken"|"tenacity"){*v=json!(0.);}
    }
    x["bulwark"]=json!(false);x["food"]=json!([]);x["drinks"]=json!([]);
    Ok(x)
}
impl Work {
    fn run(&mut self,v:&Value)->Answer {
        if !v.is_object(){return Err("expected request object".into());}
        if let Some(p)=v.get("player"){self.player=actor(p,0)?;}
        if let Some(f)=v.get("frames"){self.frames=f.clone();}
        if let Some(a)=v.get("allies"){self.allies=a.clone();}
        let player=actor(&self.player,0)?;
        let start=natural(v,"start",0,10000000)?;
        let count=natural(v,"count",1,4096)?;
        if count==0{return Err("zero batch count".into());}
        let mut modes=[true;5];
        if let Some(q)=v.get("modes"){
            modes=[false;5];
            for k in q.as_array().ok_or("modes must be an array")? {
                let idx=MODES.iter().position(|x|k.as_str()==Some(x)).ok_or("unknown mode")?;
                modes[idx]=true;
            }
        }
        let mut enabled=[true;5];
        if let Some(q)=v.get("maps"){
            enabled=[false;5];
            for k in q.as_array().ok_or("maps must be an array")? {
                let id=k.as_u64().filter(|&i|i<5).ok_or("invalid map index")?;enabled[id as usize]=true;
            }
        }
        let mut out=json!({"start":start,"count":count});
        let mut attack=vec![Value::Null;5];
        let mut defense=vec![Value::Null;5];
        for m in 0..5 {
            if !enabled[m]{continue;}
            let encounters=if m==4{50}else{4};
            if modes[0] {
                let mut p=player.clone();p["abilities"][0]=Value::Null;
                let mut sc=frame(&self.frames,m,vec![p])?;
                let mut dt=0.;let mut dmg=0.;let mut incomplete=Vec::new();
                let limit=match v.get("attackLimit"){
                    None=>36000.,
                    Some(t)=>if t.is_array(){t[m].as_f64()}else{t.as_f64()}.ok_or("attackLimit seconds required")?,
                };
                if !(1.0..=36000.).contains(&limit){return Err("attackLimit out of range".into());}
                for b in start..start+count{
                    let code=(b*16+m)as u32;
                    sc["seed"]=json!(mix(code^0x792a13be));
                    let mut sim=Sim::new(&self.gd,&sc,false)?.for_ranking();
                    let mut stop=None;
                    let r=sim.attack_block(mix(code^0x19fcd05a),if m==4{0}else{(b*4+m*3)%10},encounters,limit,&mut stop)?;
                    dmg+=r[0];dt+=r[1];
                    if r[8]<encounters as f64 {
                        incomplete.push(json!({"batch":b, "completed":r[8],"planned":encounters,
                                               "seconds":r[1],"reason":stop.ok_or("unexpected attack exit")?}));
                    }
                }
                attack[m]=json!({"damage":dmg,"seconds":dt,"timeouts":incomplete.len()});
                if !incomplete.is_empty() {attack[m]["incomplete"]=json!(incomplete);}
            }
            if modes[2] {
                let mut sc=frame(&self.frames,m,vec![player.clone()])?;
                sc["simulationTimeLimit"]=json!(60e9);
                let (mut hp,mut heal,mut raw,mut taken)=(0.,0.,0.,0.);
                for b in start..start+count {
                    let phase=match m{3=>b%10,4=>0,_=>phase(b,m)};
                    for k in 0..encounters {
                        let wave=if m==4{k+1}else{(phase+k)%10+1};
                        let ix=if m==3{21120+b*4+k}else{b*66+m*4+k};
                        sc["seed"]=json!(defense_seed(ix));
                        let d=Sim::new(&self.gd,&sc,false)?.defense_trial(wave,false)?;
                        let c=Sim::new(&self.gd,&sc,false)?.defense_trial(wave,true)?;
                        hp+=d.max_hp;heal+=d.heal;
                        raw+=c.before(d.alive_s).iter().sum::<f64>();
                        taken+=d.actual.iter().sum::<f64>();
                    }
                }
                defense[m]=json!({"hp":hp,"heal":heal,"raw":raw,"taken":taken,"episodes":count*encounters});
            }
        }
        if modes[0]{out["attack"]=Value::Array(attack);}
        if modes[2]{out["defense"]=Value::Array(defense);}
        if modes[1] {
            let mut ps=vec![player.clone()];
            for i in 2..6{
                // Exact frozen rate.rs fixtures: deck.players[0] with its gear, aura,
                // permanent effects, consumables and regeneration removed. These
                // values must not depend on the character being evaluated.
                ps.push(json!({"hrid":format!("player{}",i),"levels":[150,150,150,125,150,125,170],
                    "attackInterval":3500000000u64,"combatStyleHrid":"/combat_styles/magic",
                    "damageType":"/damage_types/water","focusTraining":"/skills/magic",
                    "primaryTraining":"/skills/magic","food":[],"drinks":[],"permanentBuffs":[],
                    "abilities":[],"equipStats":{},"baseHitpointRegenPer10":0,
                    "foodSlots":0,"drinkSlots":0,"bulwark":false,"debuffOnLevelGap":0,"taskDamageEnabled":false}));
            }
            let mut sc=frame(&self.frames,0,ps)?;
            let mut h=0.;
            for b in start..start+count{
                sc["seed"]=json!(mix(((b*16+6)as u32)^0x792a13be));
                let row=Sim::new(&self.gd,&sc,false)?.for_ranking().heal_block(2,60)?;
                h+=row[0];
            }
            out["heal"]=json!({"healing":h,"seconds":60*count});
        }
        if modes[3]||modes[4] {
            let allies=self.allies.as_array().ok_or("support modes require allies")?;
            if allies.len()!=10{return Err("expected ten support allies".into());}
            let mut ps=Vec::new();
            for (i,a)in allies.iter().enumerate(){
                let mut p=actor(a,i)?;p["abilities"][0]=Value::Null;ps.push(p);
            }
            let user=actor(&player,10)?;ps.push(dummy(&user)?);
            let baseline=frame(&self.frames,4,ps.clone())?;
            ps[10]=user;
            let candidate=frame(&self.frames,4,ps)?;
            let mut damage=[0.;2];let mut seconds=[0.;2];let mut taken=[0.;2];
            for b in start..start+count {
                let seed=202612240001+b as u64;
                let mut signature=None;
                for (idx,sc) in [&baseline,&candidate].into_iter().enumerate(){
                    for defense in [false,true] {
                        if !(if defense{modes[4]}else{modes[3]}){continue;}
                        let mut hash=0u64;
                        for wave in if defense{1..=50}else{0..=0}{
                            let row=Sim::new(&self.gd,sc,false)?.for_ranking().aux_run(seed,wave,idx==0,AUX_HP,false)?;
                            hash^=row.pack_hash;
                            if defense{taken[idx]+=row.incoming.iter().sum::<f64>();}
                            else{damage[idx]+=row.outgoing.iter().sum::<f64>();seconds[idx]+=row.sec;}
                        }
                        if *signature.get_or_insert(hash)!=hash{return Err("support rosters differ".into());}
                    }
                }
            }
            if modes[3]{out["assistAttack"]=json!({"damage0":damage[0],"seconds0":seconds[0],"damage1":damage[1],"seconds1":seconds[1]});}
            if modes[4]{out["assistDefense"]=json!({"taken0":taken[0],"taken1":taken[1]});}
        }
        Ok(out)
    }
}

// Ordinary combat. No immortality, ranking shortcut or support dummy. This
// entry never mutates the five-axis worker's cached catalog, team or player.
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn sim_party(ptr: *const u8, len: usize) -> *mut u8 {
    send(request(ptr, len).and_then(party_report))
}

pub fn party_report(mut input: Value) -> Answer {
    use crate::sim::attribution::Ledger;
    #[cfg(feature = "regression")]
    let seconds = natural(&input, "seconds", 7200, 172800)?;
    #[cfg(not(feature = "regression"))]
    let seconds = 7200_usize;
    let limit = seconds as f64 * 1e9;
    let sources = input.get("creditSources").cloned();
    let enabled = input.get("attribution").and_then(Value::as_bool).unwrap_or(true);
    let frame = input.get_mut("frame").ok_or("missing frame")?;
    let zone = &frame["zone"];
    let info = &zone["combatZoneInfo"];
    if !zone["hrid"].as_str().is_some_and(|s| s.starts_with("/actions/combat/"))
        || !zone["difficultyTier"].as_u64().is_some_and(|n| n <= 5)
        || !frame["trial"].is_null()
        || !frame["labyrinth"].is_null()
    {
        return Err("expected a regular combat zone".into());
    }
    match info["isDungeon"].as_bool() {
        Some(true) => {
            let dungeon = &info["dungeonInfo"];
            let random = dungeon["randomSpawnInfoMap"].as_object().ok_or("missing dungeon spawns")?;
            if !dungeon["maxWaves"].as_u64().is_some_and(|n| n > 0)
                || random.keys().any(|k| k.parse::<u64>().is_err())
            {
                return Err("invalid dungeon".into());
            }
        }
        Some(false) if info["fightInfo"]["randomSpawnInfo"].is_object() => {}
        _ => return Err("missing combat spawn data".into()),
    }
    let players = frame["players"].as_array_mut().ok_or("missing party")?;
    let n = players.len();
    if !(2..=5).contains(&n) {
        return Err("expected 2 to 5 party members".into());
    }
    let mut casters = Vec::with_capacity(n);
    for (i, p) in players.iter_mut().enumerate() {
        *p = actor(p, i)?;
        casters.push(p["equipStats"]["curse"].as_f64().unwrap_or(0.) > 0.);
    }
    let confirmed = sources.as_ref().map(|rules| Ledger::prepare(players, rules)).transpose()?;
    frame["simulationTimeLimit"] = json!(limit);
    frame["enableHpMpVisualization"] = json!(false);
    frame["omitWipeDetails"] = json!(true);
    frame["observeWeapons"] = json!(false);
    frame["traceLimit"] = json!(0);
    let gd = GameData::from_json(input.get("gameData").ok_or("missing game data")?)?;
    let mut sim = Sim::new(&gd, &input["frame"], false)?;
    sim.exact_limit = true;
    if let Some(confirmed) = confirmed {
        sim.ledger = Some(Box::new(Ledger::new(&mut sim.it, confirmed, enabled)));
    }
    // Native control callbacks run every 4096 events. Bound malformed setups.
    let blocks = std::cell::Cell::new(0);
    sim.simulate_controlled(limit, &|| {
        blocks.set(blocks.get() + 1);
        blocks.get() <= 1024 * seconds.div_ceil(7200)
    })?;
    if sim.res.simulated_time != limit {
        return Err("incomplete party run".into());
    }

    // The native result's damage_totals also includes damageOverTime,
    // retaliation and thorns. Player IDs were normalized by actor above.
    let mut damage = vec![0.; n];
    for (&(src, tgt), &amount) in &sim.res.damage_totals {
        if sim.it.name(tgt).starts_with("player") { continue; }
        let Some(id) = sim.it.name(src).strip_prefix("player") else { continue };
        let pos = id.parse::<usize>().map_err(|_| "invalid damage source")?;
        if !(1..=n).contains(&pos) || !amount.is_finite() || amount < 0. {
            return Err("invalid player damage".into());
        }
        damage[pos - 1] += amount;
    }

    if let Some(ledger) = &sim.ledger {
        let result = ledger.report(&damage, seconds)?;
        #[cfg(feature = "regression")]
        {
            let mut result = result;
            result["audit"] = json!({
                "events": sim.events_processed, "encounters": sim.res.encounters,
                "nextRoll": sim.next_roll(),
            });
            return Ok(result);
        }
        #[cfg(not(feature = "regression"))]
        return Ok(result);
    }

    // Backward-compatible curse-only report when no whitelist was supplied.
    // Each cell is already included in the dealer's damage. The native
    // allocator excludes self-buffs and divides shared curse by stack owner.
    let mut adjusted = damage.clone();
    let mut transfers = Vec::with_capacity(n);
    let mut dot_bonus = Vec::with_capacity(n);
    for (dealer, row) in sim.transfers[..n].iter().enumerate() {
        let given = row[..n].iter().sum::<f64>();
        let credit = sim.curse_credit[dealer];
        let bonus = credit.iter().sum::<f64>();
        if !bonus.is_finite() || given > bonus + 1e-6 || bonus > damage[dealer] + 1e-6 {
            return Err("inconsistent curse attribution".into());
        }
        adjusted[dealer] -= given;
        for (owner, &amount) in row[..n].iter().enumerate() {
            if !amount.is_finite() || amount < 0.
                || (amount != 0. && (dealer == owner || !casters[owner]))
            {
                return Err("invalid curse transfer".into());
            }
            adjusted[owner] += amount;
        }
        transfers.push(&row[..n]);
        dot_bonus.push(credit[1]);
    }
    let total = damage.iter().sum::<f64>();
    if !total.is_finite() || (adjusted.iter().sum::<f64>() - total).abs() > 1e-6 {
        return Err("party damage must be conserved".into());
    }
    Ok(json!({
        "damage": damage,
        "transfers": transfers,
        "dotBonus": dot_bonus,
        "seconds": sim.res.simulated_time / 1e9
    }))
}
