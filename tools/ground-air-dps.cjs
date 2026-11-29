/* 300 km 検証場で1中隊ずつの打撃を測る。的は動かず（--fireback のときは撃ち返す）、いつも攻め手に見えている（2026-11-29、docs/ground-tuning.md）。
   node tools/ground-air-dps.cjs [--attackers=fighter,attack,...] [--targets=infantry,vehicle,...] [--seconds=600] [--seed=1] [--per=小隊数] [--fireback]（的が撃ち返す）
   --per 省略時は両軍とも作戦データの既定。指定時は自軍だけ変更する。 */
const { parseArgs } = require('node:util');
const { openGame } = require('./browser.cjs');

const ATTACKERS = ['fighter', 'attack', 'supportAircraft', 'was', 'vehicle'];
const TARGETS = ['infantry', 'heavyInfantry', 'vehicle', 'was', 'wasCruise', 'wasLow', 'attack', 'mobileAA'];
// 的の高さ違い: wasCruise＝巡航中の W.A.S.、wasLow＝低空の W.A.S.
const TARGET_KIND = { wasCruise: 'was', wasLow: 'was' };
const TARGET_BAND = { wasCruise: 'cruise', wasLow: 'low', attack: 'low' };
const BAND = { fighter: 'high', attack: 'low', supportAircraft: 'high' };

function setupAirDps(cfg) {
  const originalRandom = Math.random;
  let rng = cfg.seed >>> 0 || 1;
  const random = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  Math.random = random;
  try {
    const operations = WOS_DATA.operations;
    const index = operations.findIndex(o => o.id === 'groundfield300');
    const base = operations[index];
    // 検証場の西側の平地。航空機は西から進入する。地上の的は西を向く。
    const targetAt = [148, 123];
    const attackerAt = [targetAt[0] - (cfg.aircraft ? 30 : 2.5), targetAt[1]];
    const source = {
      ...base, groundSea: [], groundStaticEnemies: true,
      quick: [{ name: '測定の攻め手', kind: cfg.attacker, at: attackerAt, band: cfg.attackerBand,
        stance: 'engage', ...(cfg.per === undefined ? {} : { platoons: cfg.per }) }],
      enemies: [{ name: '測定の的', kind: cfg.target, at: targetAt, band: cfg.targetBand,
        ...(cfg.fireback ? { stance: 'engage' } : { stance: 'evade', groundHoldFire: true, silent: true }) }],
      win: { type: 'groundHQ', text: '測定：的を全滅させる' },
    };
    operations[index] = source;
    autoMode = false;
    try {
      reset({ op: source.id, fleets: source.quick });
    } finally {
      operations[index] = base;
    }
    if (talking) endTalk();
    setSpeed(0);
    endDeploy();
    menuOpen = false;
    document.body.classList.remove('inmenu');
    document.getElementById('menu').hidden = true;

    const attacker = fleets.find(f => f.team === 0);
    const target = fleets.find(f => f.team === 1);
    for (const [f, at, heading] of [[attacker, attackerAt, 1], [target, targetAt, -1]]) {
      // 航空機は作戦の始めにマップの外から入る（2026-11-29）。測るときは入る途中を省いて決めた場所から始める。
      if (f.groundAirTransit) {
        f.groundAirTransit = null; f.groundAirState = null; f.groundAirSquad = null;
        f.pos.copy(groundPoint(...at)); f.pos.y = groundUnitHeight(f);
      }
      if (groundDistanceTo(f, { pos: groundPoint(...at) }) > 1e-6) {
        throw new Error(`${f.name}を指定の座標に置けません`);
      }
      f.heading.set(heading, 0, 0);
      f.march.copy(f.heading);
      f.groundTrack = null;
      f.groundBodyGeometry = null;
    }
    groundUpdateSight();

    const m = window.airDps = {
      label: cfg.label, attacker, target, random, start: gameSec, aircraft: cfg.aircraft, steps: 0,
      attackerBodies: attacker.bodies ? attacker.bodies.length : 1, attackerLost: null, attackerHp0: attacker.hpPool,
      firstHit: null, lastHit: null, wipeout: null, hp: 0, morale: 0, killed: 0, passes: [],
      distanceKm: groundDistanceTo(attacker, target) / GROUND_SCALE, blocked: null,
    };
    if (attacker.groundKind === 'supportAircraft') {
      if (!groundIndirectTarget(attacker, target)) m.blocked = '地点攻撃は地上目標のみ';
      else if (!groundStrikeCommand([attacker], target.pos.clone())) m.blocked = '地点攻撃の進入経路なし';
    } else if (groundManualTargetAllowed(attacker, target)) {
      select(attacker);
      if (cfg.aircraft) {
        // 30 km 離れたまま交戦を始めると、航空隊の進入経路が交戦区画に収まらない。
        // 実際の移動命令で15 km先へ進み、プレイヤーと同じ予約命令で攻撃する。
        groupOrder({ type: 'move', dest: groundPoint(targetAt[0] - 15, targetAt[1]) });
        if (attacker.order?.type !== 'move') throw new Error('航空隊の進入点へ移動できません');
      }
      groupOrder({ type: 'attack', target, queue: cfg.aircraft });
      if (!(cfg.aircraft ? attacker.queue : [attacker.order]).some(o => o?.type === 'attack')) {
        throw new Error('攻撃命令を受け付けません');
      }
    } else if (!(groundAirTarget(target) && groundAutoAAReady(attacker) && groundAARange(attacker, target) > 0 &&
      groundFireFactor(attacker, target, true) > 0 && groundAAHeightAllows(attacker, target.pos, target))) {
      m.blocked = '対応する射撃・高度なし';
    }
  } finally {
    Math.random = originalRandom;
  }
}

function advanceAirDps(seconds) {
  const m = window.airDps;
  const originalDamage = damage;
  const originalRandom = Math.random;
  const originalSeen = groundSeenBy;
  // 撃つ力だけを比べるため、的はいつも攻め手に見えている（ゲームでは斥候や支援機が見つける）。
  groundSeenBy = function (team, t) { return t === m.target && team === m.attacker.team || originalSeen.apply(this, arguments); };
  damage = function (t, amount, src) {
    if (t !== m.target || src !== m.attacker) return originalDamage.apply(this, arguments);
    const hp = t.hpPool;
    const morale = t.groundMorale ?? 0;
    const bodies = groundAliveBodies(t);
    const result = originalDamage.apply(this, arguments);
    const hpLoss = Math.max(0, hp - t.hpPool);
    const moraleLoss = Math.max(0, morale - (t.groundMorale ?? 0));
    const killed = Math.max(0, bodies - groundAliveBodies(t));
    if (hpLoss > 0 || moraleLoss > 0 || killed > 0) {
      const at = gameSec - m.start;
      m.firstHit ??= at;
      if (m.aircraft) {
        if (m.lastHit === null || at - m.lastHit >= 2 - 1e-8) {
          m.passes.push({ firstHit: at, lastHit: at, hp: 0, morale: 0, killed: 0 });
        }
        const pass = m.passes.at(-1);
        pass.lastHit = at;
        pass.hp += hpLoss;
        pass.morale += moraleLoss;
        pass.killed += killed;
      }
      m.lastHit = at;
      m.hp += hpLoss;
      m.morale += moraleLoss;
      m.killed += killed;
    }
    if (!t.alive) m.wipeout = gameSec - m.start;
    return result;
  };
  Math.random = m.random;
  try {
    const tick = .05 * groundRuleSet().movement.timeScale;
    const limit = Math.floor((seconds + 1e-8) / tick);
    const chunk = Math.floor(10 / tick);
    const end = Math.min(limit, m.steps + chunk);
    const lost = () => m.attacker.bodies ? m.attacker.bodies.filter(b => !b.alive).length : (m.attacker.alive ? 0 : 1);
    const stopped = () => m.blocked || !m.target.alive || !m.attacker.alive || over;
    while (m.steps < end && !stopped()) {
      step(.05);
      m.steps++;
      { const n = lost(); if (n > 0) m.firstLoss ??= gameSec - m.start; m.lost = n; }
    }
    return !!stopped() || m.steps >= limit;
  } finally {
    Math.random = originalRandom;
    damage = originalDamage;
    groundSeenBy = originalSeen;
  }
}

function airDpsResult() {
  const m = window.airDps;
  const elapsed = gameSec - m.start;
  const sinceFirstHit = m.firstHit === null ? null : elapsed - m.firstHit;
  const round = n => n === null ? null : +n.toFixed(4);
  return {
    attacker: m.attacker.groundKind, target: m.label || m.target.groundKind, targetBand: m.target.band,
    attackerPlatoons: m.attacker.groundPlatoons, targetPlatoons: m.target.groundPlatoons,
    targetBodies: m.target.bodies0, distanceKm: round(m.distanceKm),
    lost: m.lost ?? 0, attackerBodies: m.attackerBodies, firstLoss: m.firstLoss ?? null, attackerAlive: m.attacker.alive,
    status: m.blocked ? '撃てない' : m.firstHit === null ? '命中なし' : m.wipeout === null ? '命中' : '全滅',
    reason: m.blocked, seconds: round(elapsed), firstHit: round(m.firstHit),
    hp: round(m.hp), morale: round(m.morale), killed: m.killed, wipeout: round(m.wipeout),
    dpsSinceFirstHit: sinceFirstHit > 1e-8 ? round(m.hp / sinceFirstHit) : null,
    dpsSincePlacement: elapsed > 1e-8 ? round(m.hp / elapsed) : null,
    passes: m.passes.map(p => ({ firstHit: round(p.firstHit), lastHit: round(p.lastHit),
      hp: round(p.hp), morale: round(p.morale), killed: p.killed })),
  };
}

function printTable(results) {
  const display = n => n ?? '—';
  console.log('| 攻め手 | 的 | 落とされた | 結果 | 経過 秒 | 初撃 秒 | 耐久打撃 | 士気打撃 | 撃破 | 全滅 秒 | DPS 初撃から | DPS 配置から | パスごとの耐久打撃 |');
  console.log('|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const r of results) {
    const passes = r.passes.map(p => `${p.hp}（${p.firstHit}–${p.lastHit}秒）`).join('、') || '—';
    const cells = [r.attacker, r.target, `${r.lost}/${r.attackerBodies}${r.firstLoss!=null?`（${+r.firstLoss.toFixed(1)}秒〜）`:''}`, r.status, r.seconds, r.firstHit, r.hp, r.morale, `${r.killed}/${r.targetBodies}`,
      r.wipeout, r.dpsSinceFirstHit, r.dpsSincePlacement, passes];
    console.log(`| ${cells.map(display).join(' | ')} |`);
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    attackers: { type: 'string', default: ATTACKERS.join(',') },
    targets: { type: 'string', default: TARGETS.join(',') },
    seconds: { type: 'string', default: '600' }, seed: { type: 'string', default: '1' },
    per: { type: 'string' }, fireback: { type: 'boolean', default: false },
  } });
  const list = (name, allowed) => {
    const entries = values[name].split(',').map(v => v.trim());
    if (entries.some(v => !allowed.includes(v))) throw new Error(`--${name} に指定できる値は ${allowed.join(',')} です`);
    return [...new Set(entries)];
  };
  const attackers = list('attackers', ATTACKERS);
  const targets = list('targets', TARGETS);
  const seconds = Number(values.seconds);
  const seed = Number(values.seed);
  const per = values.per === undefined ? undefined : Number(values.per);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('--seconds には正の数を指定してください');
  if (!values.seed.trim() || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error('--seed には0以上4294967295以下の整数を指定してください');
  }
  if (per !== undefined && (!Number.isSafeInteger(per) || per < 1)) throw new Error('--per には正の整数を指定してください');

  const { browser, page, errors } = await openGame({ width: 1600, height: 900 });
  try {
    for (const fn of [advanceAirDps, airDpsResult]) await page.evaluate(`window.${fn.name}=${fn.toString()}`);
    const results = [];
    for (const attacker of attackers) {
      for (const target of targets) {
        await page.evaluate(setupAirDps, { attacker, target: TARGET_KIND[target] || target, label: target, seed, fireback: values.fireback, per, aircraft: !!BAND[attacker],
          attackerBand: BAND[attacker] || 'ground', targetBand: TARGET_BAND[target] || 'ground' });
        let done;
        do {
          done = await page.evaluate(limit => advanceAirDps(limit), seconds);
          if (errors.length) throw new Error(errors.join('\n'));
        } while (!done);
        results.push(await page.evaluate(() => airDpsResult()));
      }
    }
    console.log(JSON.stringify({ seed, seconds, results }));
    console.log();
    printTable(results);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
