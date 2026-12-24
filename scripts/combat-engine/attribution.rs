//! Read-only observation of paid party damage. Only sim_party installs this
//! ledger. It never rolls live RNG, changes a buff or runs a second fight.
use super::{calc_tick, DType, Interner, SmallVec, Unit};
use serde_json::{json, Value};

const N: usize = 5;
const CURSE: usize = 0;
const PHYSICAL: usize = 1;
const ELEMENTAL: usize = 2;
const MAIM: usize = 3;
const FRACTURE: usize = 4;
const SOURCES: [&str; 5] = [
    "curse",
    "/abilities/fierce_aura",
    "/abilities/mystic_aura",
    "/abilities/maim",
    "/abilities/fracturing_impact",
];
type Confirmed = [[bool; SOURCES.len()]; N];
type Matrix = [[f64; N]; N];

#[derive(Clone, Debug)]
struct Effect {
    owner: usize,
    kind: usize,
    strength: f64,
}

/// D0 and D1 are capped HP losses, frozen when the direct hit lands. DoTs
/// retain the winning buff owners, including the actual curse stack split.
#[derive(Clone, Debug)]
pub struct Snapshot {
    aura: Option<Effect>,
    vulnerable: SmallVec<[Effect; 6]>,
    d0: f64,
    d1: f64,
}

pub(crate) struct Ledger {
    enabled: bool,
    confirmed: Confirmed,
    aura_ids: [u32; 4],
    taken_ids: [u32; 2],
    paid: [Matrix; SOURCES.len()],
    dot: [f64; N],
}

impl Ledger {
    // Strip only unobserved sources from template actors, before compiling
    // them. Otherwise a high-level fallback skill can suppress a real source.
    pub(crate) fn prepare(players: &mut [Value], rules: &Value) -> Result<Confirmed, String> {
        let rules = rules
            .as_array()
            .filter(|r| r.len() == players.len())
            .ok_or("expected creditSources per player")?;
        let mut confirmed = [[false; SOURCES.len()]; N];
        for (i, (player, list)) in players.iter_mut().zip(rules).enumerate() {
            for key in list.as_array().ok_or("expected credit source list")? {
                let k = SOURCES
                    .iter()
                    .position(|&s| key.as_str() == Some(s))
                    .ok_or("unknown credit source")?;
                confirmed[i][k] = true;
            }
            if !confirmed[i][CURSE] {
                player["equipStats"]["curse"] = json!(0.);
            } else if player["equipStats"]["curse"].as_f64().unwrap_or(0.) <= 0. {
                return Err("confirmed curse missing from actor".into());
            }
            let slots = player["abilities"]
                .as_array_mut()
                .ok_or("expected ability array")?;
            for (kind, &name) in SOURCES.iter().enumerate().skip(1) {
                let mut present = false;
                for slot in slots
                    .iter_mut()
                    .filter(|slot| slot["hrid"].as_str() == Some(name))
                {
                    if !confirmed[i][kind] {
                        *slot = Value::Null;
                    } else {
                        present |= slot["level"].as_f64().is_some_and(|x| x > 0.);
                    }
                }
                if confirmed[i][kind] && !present {
                    return Err(format!("confirmed ability missing from actor: {name}"));
                }
            }
        }
        Ok(confirmed)
    }

    pub(crate) fn new(it: &mut Interner, confirmed: Confirmed, enabled: bool) -> Self {
        Self {
            enabled,
            confirmed,
            aura_ids: [
                "/buff_uniques/fierce_aura",
                "/buff_uniques/mystic_aura_water_amplify",
                "/buff_uniques/mystic_aura_nature_amplify",
                "/buff_uniques/mystic_aura_fire_amplify",
            ]
            .map(|id| it.id(id)),
            taken_ids: ["/buff_uniques/maim", "/buff_uniques/fracturing_impact"]
                .map(|id| it.id(id)),
            paid: [[[0.; N]; N]; SOURCES.len()],
            dot: [0.; N],
        }
    }

    // The engine has already resolved strongest/equal/expired competitors.
    // Never re-evaluate a suppressed instance, even when the winner is self.
    fn active(&self, dealer: usize, unit: &Unit, id: u32, kind: usize) -> Option<Effect> {
        let buff = unit.combat_buffs.get(&id)?;
        let owner = buff.source?;
        (owner != dealer && owner < N && self.confirmed[owner][kind] && buff.flat > 0.).then_some(
            Effect {
                owner,
                kind,
                strength: buff.flat,
            },
        )
    }

    /// Replay at most two *damage* rolls with the same pre-roll RNG state.
    /// D0 retains self effects. D1 adds the winning external aura. D2 is the
    /// actual paid damage including all simultaneous vulnerabilities.
    #[allow(clippy::too_many_arguments)]
    pub(super) fn hit(
        &mut self,
        dealer: usize,
        attacker: &Unit,
        target: &Unit,
        dtype: DType,
        curse: f64,
        owners: &[f64; 11],
        d2: f64,
        dot_ratio: f64,
        replay: impl Fn(f64, f64) -> f64,
    ) -> Option<Box<Snapshot>> {
        if !self.enabled || d2 <= 0. || !attacker.is_player || target.is_player || dealer >= N {
            return None;
        }
        let aura = match dtype {
            DType::Physical => self.active(dealer, attacker, self.aura_ids[0], PHYSICAL),
            DType::Water => self.active(dealer, attacker, self.aura_ids[1], ELEMENTAL),
            DType::Nature => self.active(dealer, attacker, self.aura_ids[2], ELEMENTAL),
            DType::Fire => self.active(dealer, attacker, self.aura_ids[3], ELEMENTAL),
            _ => None,
        };
        let mut vulnerable = SmallVec::<[Effect; 6]>::new();
        for (id, kind) in self.taken_ids.into_iter().zip([MAIM, FRACTURE]) {
            if let Some(effect) = self.active(dealer, target, id, kind) {
                vulnerable.push(effect);
            }
        }
        if curse > 0. {
            for (owner, &strength) in owners[..N].iter().enumerate() {
                // Engine tracks only positive added strength, never capped refreshes.
                if strength > 0. && owner != dealer && self.confirmed[owner][CURSE] {
                    vulnerable.push(Effect {
                        owner,
                        kind: CURSE,
                        strength,
                    });
                }
            }
        }
        if aura.is_none() && vulnerable.is_empty() {
            return None;
        }
        let taken = vulnerable.iter().map(|v| v.strength).sum::<f64>();
        let d1 = if taken > 0. { replay(0., taken) } else { d2 };
        let d0 = aura
            .as_ref()
            .map(|a| replay(a.strength, taken))
            .unwrap_or(d1);
        let mut snapshot = Snapshot {
            aura,
            vulnerable,
            d0,
            d1,
        };
        self.allocate(dealer, &snapshot, d0, d1, d2);
        if dot_ratio > 0. && d2 != d0 {
            snapshot.d0 *= dot_ratio;
            snapshot.d1 *= dot_ratio;
            Some(Box::new(snapshot))
        } else {
            None
        }
    }

    pub(super) fn tick(
        &mut self,
        dealer: usize,
        snapshot: &Snapshot,
        total: f64,
        current: f64,
        d2: f64,
    ) {
        if d2 <= 0. {
            return;
        }
        // calc_tick is a difference of rounded cumulative values. Clamp
        // stages per tick so that neither rounding nor overkill creates credit.
        let d1 = calc_tick(snapshot.d1, total, current);
        let d0 = calc_tick(snapshot.d0, total, current);
        let paid = self.allocate(dealer, snapshot, d0, d1, d2);
        self.dot[dealer] += paid;
    }

    fn allocate(&mut self, dealer: usize, s: &Snapshot, d0: f64, d1: f64, d2: f64) -> f64 {
        // D2 - D0 fixes the total pool. A rounded-down D1 may alter the
        // split, never the pool. Keep both unmodified rolls for later ticks.
        let d0 = d0.clamp(0., d2);
        let d1 = d1.clamp(d0, d2);
        if let Some(a) = &s.aura {
            self.paid[a.kind][dealer][a.owner] += d1 - d0;
        }
        if d2 > d1 && !s.vulnerable.is_empty() {
            let total: f64 = s.vulnerable.iter().map(|v| v.strength).sum();
            for v in &s.vulnerable {
                self.paid[v.kind][dealer][v.owner] += (d2 - d1) * (v.strength / total);
            }
        }
        d2 - d0
    }

    pub(crate) fn report(&self, damage: &[f64], seconds: usize) -> Result<Value, String> {
        let n = damage.len();
        let mut transfers = [[0.; N]; N];
        let mut sources = json!({});
        let square = |m: &Matrix| Value::Array(m[..n].iter().map(|r| json!(&r[..n])).collect());
        for (kind, source) in SOURCES.iter().enumerate() {
            for (dealer, row) in self.paid[kind].iter().enumerate() {
                for (owner, &amount) in row.iter().enumerate() {
                    if !amount.is_finite()
                        || amount < 0.
                        || (amount > 0.
                            && (dealer == owner
                                || owner >= n
                                || dealer >= n
                                || !self.confirmed[owner][kind]))
                    {
                        return Err("invalid source attribution".into());
                    }
                    transfers[dealer][owner] += amount;
                }
            }
            sources[source] = square(&self.paid[kind]);
        }
        let mut adjusted = damage.to_vec();
        for (dealer, row) in transfers[..n].iter().enumerate() {
            let paid = row.iter().sum::<f64>();
            let tolerance = 1e-6 + damage[dealer] * 1e-11;
            if paid > damage[dealer] + tolerance || self.dot[dealer] > paid + tolerance {
                return Err("credited more than actual damage".into());
            }
            adjusted[dealer] -= paid;
            for (owner, amount) in row[..n].iter().enumerate() {
                adjusted[owner] += amount;
            }
        }
        let total = damage.iter().sum::<f64>();
        if !total.is_finite() || (adjusted.iter().sum::<f64>() - total).abs() > 1e-6 + total * 1e-12
        {
            return Err("party damage must be conserved".into());
        }
        Ok(
            json!({"damage":damage, "seconds":seconds, "transfers":square(&transfers),
            "bySource":sources, "dotBonus":&self.dot[..n]}),
        )
    }
}

#[cfg(feature = "regression")]
impl super::Sim<'_> {
    pub(crate) fn next_roll(&self) -> f64 {
        self.rng.clone().next()
    }
}
