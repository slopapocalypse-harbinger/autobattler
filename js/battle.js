(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const { clamp, createRng, round, deepClone, sum } = AutoBattle.utils;
  const { getTemplate } = AutoBattle.units;
  const { getItem } = AutoBattle.items;
  const { getCombinedUpgradeEffects } = AutoBattle.shop;

  function hasLivingUnits(team) {
    return team.some((unit) => unit && unit.alive);
  }

  function getLivingUnits(team) {
    return team.filter((unit) => unit && unit.alive);
  }

  function sortByFrontline(team) {
    return getLivingUnits(team).sort((left, right) => left.slotIndex - right.slotIndex);
  }

  function getFrontmost(team) {
    return sortByFrontline(team)[0] || null;
  }

  function getLowestHp(team) {
    return getLivingUnits(team).sort((left, right) => {
      const leftRatio = left.hp / left.maxHp;
      const rightRatio = right.hp / right.maxHp;
      if (leftRatio !== rightRatio) {
        return leftRatio - rightRatio;
      }
      if (left.hp !== right.hp) {
        return left.hp - right.hp;
      }
      return left.slotIndex - right.slotIndex;
    })[0] || null;
  }

  function getHighestAttack(team) {
    return getLivingUnits(team).sort((left, right) => {
      if (left.attack !== right.attack) {
        return right.attack - left.attack;
      }
      return left.slotIndex - right.slotIndex;
    })[0] || null;
  }

  function getRandomLiving(team, rng) {
    const living = getLivingUnits(team);
    return living.length ? living[rng.int(0, living.length - 1)] : null;
  }

  function getTauntTarget(team) {
    return getLivingUnits(team)
      .filter((unit) => unit.tauntTurns > 0)
      .sort((left, right) => left.slotIndex - right.slotIndex)[0] || null;
  }

  function getTeamAuraAttackBonus(team, actor) {
    return team.some((unit) => unit.alive && unit.passiveKey === "banner-aura" && unit.id !== actor.id) ? 0.05 : 0;
  }

  function createCombatant(unit, side, slotIndex, combinedBonuses) {
    const template = getTemplate(unit.templateId);
    const item = unit.itemId ? getItem(unit.itemId) : null;
    const stats = deepClone(unit.derivedStats);
    const bonusMultiplier = side === "player" ? combinedBonuses : { attackPct: 0, hpPct: 0, critChance: 0 };
    const itemBonuses = item?.statBonuses || {};
    const state = {
      id: unit.id,
      sourceId: unit.id,
      team: side,
      slotIndex,
      templateId: unit.templateId,
      name: unit.name,
      level: unit.level,
      rarity: unit.rarity,
      classKey: unit.classKey,
      abilityKey: unit.abilityKey,
      abilityName: template?.ability?.name || "Ability",
      abilityCooldown: template?.ability?.cooldown || 2,
      passiveKey: unit.passiveKey,
      passiveName: template?.passive?.name || "Passive",
      itemId: unit.itemId || null,
      itemName: item?.name || null,
      flavor: unit.flavor || template?.flavor || "",
      maxHp: Math.round(stats.maxHp * (1 + (bonusMultiplier.hpPct || 0))) + (itemBonuses.maxHp || 0),
      hp: 0,
      attack: Math.round(stats.attack * (1 + (bonusMultiplier.attackPct || 0))) + (itemBonuses.attack || 0),
      defense: Math.max(1, stats.defense + (itemBonuses.defense || 0)),
      speed: clamp(stats.speed + (itemBonuses.speed || 0), 4, 30),
      critChance: clamp(stats.critChance + (bonusMultiplier.critChance || 0) + (itemBonuses.critChance || 0), 0, 0.65),
      critDamage: clamp(stats.critDamage + (itemBonuses.critDamage || 0), 1.45, 2.65),
      shield: 0,
      tauntTurns: 0,
      healPower: itemBonuses.healPower || 0,
      abilityPower: itemBonuses.abilityPower || 0,
      healShieldPct: 0,
      critLifesteal: 0,
      nextActionAt: 0,
      cooldownRemaining: 0,
      actionCount: 0,
      alive: true,
      bossUnit: Boolean(unit.bossUnit),
    };

    if (state.passiveKey === "iron-resolve") {
      state.maxHp = Math.round(state.maxHp * 1.12);
    }
    if (state.passiveKey === "shadow-instinct") {
      state.critChance = clamp(state.critChance + 0.08, 0, 0.7);
    }
    if (state.passiveKey === "kindled-mind") {
      state.abilityPower += 0.14;
    }
    if (state.passiveKey === "long-sight") {
      state.speed = clamp(state.speed + 6, 4, 32);
    }
    if (state.passiveKey === "charged-core") {
      state.abilityPower += 0.18;
    }
    if (state.passiveKey === "duelist-thirst") {
      state.critLifesteal = 0.2;
    }
    if (state.passiveKey === "moon-edge") {
      state.critDamage = clamp(state.critDamage + 0.15, 1.45, 2.8);
      state.speed = clamp(state.speed + 4, 4, 34);
    }
    if (state.passiveKey === "steady-hands") {
      state.healPower += 0.18;
    }
    if (state.passiveKey === "radiant-overflow") {
      state.healShieldPct += 0.2;
    }
    if (state.passiveKey === "living-fortress") {
      state.shield += Math.round(state.maxHp * 0.12);
      state.tauntDurationBonus = 1;
    } else {
      state.tauntDurationBonus = 0;
    }

    state.maxHp = Math.max(1, state.maxHp);
    state.hp = state.maxHp;
    state.nextActionAt = round(100 / Math.max(4, state.speed) + slotIndex * 0.01 + (side === "enemy" ? 0.005 : 0), 3);
    return state;
  }

  function compileTeam(team, side, combinedBonuses) {
    return team
      .map((unit, slotIndex) => (unit ? createCombatant(unit, side, slotIndex, combinedBonuses) : null))
      .filter(Boolean);
  }

  function applyDamage(target, damage) {
    const beforeShield = target.shield;
    const absorbed = Math.min(beforeShield, damage);
    target.shield -= absorbed;
    const hpDamage = Math.max(0, damage - absorbed);
    target.hp = Math.max(0, target.hp - hpDamage);
    if (target.hp <= 0) {
      target.alive = false;
    }
    return {
      amount: hpDamage,
      rawAmount: damage,
      absorbed,
      defeated: !target.alive,
    };
  }

  function grantShield(target, amount) {
    const shieldAmount = Math.max(0, Math.round(amount));
    target.shield += shieldAmount;
    return shieldAmount;
  }

  function restoreHealth(target, amount) {
    const healAmount = Math.max(0, Math.round(amount));
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + healAmount);
    return target.hp - before;
  }

  function getPowerModifier(actor, allies, target, isAbility) {
    let modifier = 1 + getTeamAuraAttackBonus(allies, actor);

    if (isAbility) {
      modifier += actor.abilityPower;
    }
    if (actor.passiveKey === "clean-finish" && target && target.hp >= target.maxHp * 0.95) {
      modifier += 0.1;
    }

    return modifier;
  }

  function attackTarget(actor, target, config) {
    const powerModifier = getPowerModifier(actor, config.allies, target, config.isAbility);
    let damage = Math.max(1, Math.round(actor.attack * config.multiplier * powerModifier - target.defense));
    const critChance = clamp(actor.critChance + (config.extraCritChance || 0), 0, 0.8);
    const isCrit = config.canCrit === false ? false : config.rng.chance(critChance);

    if (isCrit) {
      damage = Math.round(damage * (config.critMultiplier || actor.critDamage));
    }

    const resolution = applyDamage(target, damage);
    return {
      targetId: target.id,
      targetName: target.name,
      type: "damage",
      amount: resolution.amount,
      rawAmount: resolution.rawAmount,
      absorbed: resolution.absorbed,
      crit: isCrit,
      defeated: resolution.defeated,
    };
  }

  function healTarget(actor, target, config) {
    const totalModifier = config.multiplier * (1 + actor.healPower + (config.isAbility ? actor.abilityPower : 0));
    const restored = restoreHealth(target, actor.attack * totalModifier + (config.flatBonus || 0));
    let shieldAmount = 0;

    if (actor.healShieldPct > 0) {
      shieldAmount += grantShield(target, restored * actor.healShieldPct);
    }
    if (config.extraShieldPct) {
      shieldAmount += grantShield(target, restored * config.extraShieldPct);
    }
    if (config.flatShield) {
      shieldAmount += grantShield(target, config.flatShield);
    }

    return {
      targetId: target.id,
      targetName: target.name,
      type: "heal",
      amount: restored,
      rawAmount: restored,
      absorbed: 0,
      crit: false,
      shieldAmount,
      defeated: false,
    };
  }

  function lifestealFromEntry(actor, entry) {
    if (!entry.crit || actor.critLifesteal <= 0 || entry.amount <= 0) {
      return null;
    }
    const healed = restoreHealth(actor, entry.amount * actor.critLifesteal);
    if (healed <= 0) {
      return null;
    }
    return {
      targetId: actor.id,
      targetName: actor.name,
      type: "heal",
      amount: healed,
      rawAmount: healed,
      absorbed: 0,
      crit: false,
      shieldAmount: 0,
      defeated: false,
    };
  }

  function chooseHostileTarget(actor, enemies, rng) {
    const tauntTarget = getTauntTarget(enemies);
    if (tauntTarget) {
      return tauntTarget;
    }

    if (actor.classKey === "rogue") {
      return getLowestHp(enemies) || getFrontmost(enemies);
    }
    if (actor.classKey === "mage") {
      return getRandomLiving(enemies, rng) || getFrontmost(enemies);
    }
    if (actor.classKey === "archer") {
      return getHighestAttack(enemies) || getFrontmost(enemies);
    }

    return getFrontmost(enemies) || getLowestHp(enemies);
  }

  function chooseAction(actor, allies, enemies) {
    const woundedAlly = getLivingUnits(allies).some((unit) => unit.hp < unit.maxHp);
    if (actor.cooldownRemaining <= 0) {
      if (actor.classKey === "healer" && !woundedAlly) {
        return "basic";
      }
      return "ability";
    }
    return "basic";
  }

  function createActionRecord(actor, time, actionType, text, entries, playerTeam, enemyTeam) {
    return {
      time: round(time, 2),
      actorId: actor.id,
      actorName: actor.name,
      actorTeam: actor.team,
      actionType,
      abilityKey: actionType === "ability" ? actor.abilityKey : null,
      abilityName: actionType === "ability" ? actor.abilityName : "Basic Attack",
      targetIds: entries.map((entry) => entry.targetId),
      entries,
      defeats: entries.filter((entry) => entry.defeated).map((entry) => entry.targetName),
      text,
      snapshot: createSnapshot(playerTeam, enemyTeam),
    };
  }

  function describeDamage(entry) {
    const parts = [];
    if (entry.amount > 0) {
      parts.push(`${entry.amount}`);
    }
    if (entry.absorbed > 0) {
      parts.push(`${entry.absorbed} shielded`);
    }
    if (entry.crit) {
      parts.push("crit");
    }
    return parts.join(" ");
  }

  function resolveBasicAttack(actor, allies, enemies, rng) {
    const target = chooseHostileTarget(actor, enemies, rng);
    if (!target) {
      return { entries: [], text: `${actor.name} found no target.` };
    }

    const damageEntry = attackTarget(actor, target, {
      allies,
      rng,
      multiplier: 1,
      isAbility: false,
    });
    const extraEntries = [];
    const lifestealEntry = lifestealFromEntry(actor, damageEntry);
    if (lifestealEntry) {
      extraEntries.push(lifestealEntry);
    }

    return {
      entries: [damageEntry, ...extraEntries],
      text: `${actor.name} attacked ${target.name} for ${describeDamage(damageEntry)} damage.`,
    };
  }

  function resolveAbility(actor, allies, enemies, rng) {
    switch (actor.abilityKey) {
      case "shield-wall": {
        const shieldAmount = grantShield(actor, actor.maxHp * 0.3);
        actor.tauntTurns = 2 + (actor.tauntDurationBonus || 0);
        return {
          entries: [
            {
              targetId: actor.id,
              targetName: actor.name,
              type: "shield",
              amount: 0,
              rawAmount: 0,
              absorbed: 0,
              crit: false,
              shieldAmount,
              defeated: false,
            },
          ],
          text: `${actor.name} used ${actor.abilityName}, gaining ${shieldAmount} shield and Taunt.`,
        };
      }
      case "power-strike": {
        const target = chooseHostileTarget(actor, enemies, rng);
        if (!target) {
          return { entries: [], text: `${actor.name} had no one to strike.` };
        }
        const entry = attackTarget(actor, target, {
          allies,
          rng,
          multiplier: 1.6,
          isAbility: true,
        });
        const lifestealEntry = lifestealFromEntry(actor, entry);
        return {
          entries: lifestealEntry ? [entry, lifestealEntry] : [entry],
          text: `${actor.name} used ${actor.abilityName} on ${target.name} for ${describeDamage(entry)}.`,
        };
      }
      case "first-aid": {
        const target = getLowestHp(allies);
        if (!target || target.hp >= target.maxHp) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const entry = healTarget(actor, target, {
          multiplier: 1.35,
          isAbility: true,
        });
        return {
          entries: [entry],
          text: `${actor.name} used ${actor.abilityName}, restoring ${entry.amount} HP to ${target.name}.`,
        };
      }
      case "backstab": {
        const target = chooseHostileTarget(actor, enemies, rng);
        if (!target) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const executionBonus = target.hp <= target.maxHp * 0.5 ? 1.35 : 1;
        const entry = attackTarget(actor, target, {
          allies,
          rng,
          multiplier: 1.22 * executionBonus,
          isAbility: true,
          extraCritChance: 0.05,
        });
        const lifestealEntry = lifestealFromEntry(actor, entry);
        return {
          entries: lifestealEntry ? [entry, lifestealEntry] : [entry],
          text: `${actor.name} used ${actor.abilityName} on ${target.name} for ${describeDamage(entry)}.`,
        };
      }
      case "fireball": {
        const primary = chooseHostileTarget(actor, enemies, rng);
        if (!primary) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const entryList = [];
        const primaryEntry = attackTarget(actor, primary, {
          allies,
          rng,
          multiplier: 1.24,
          isAbility: true,
        });
        entryList.push(primaryEntry);
        const splashTargets = getLivingUnits(enemies).filter((unit) => unit.id !== primary.id);
        splashTargets.forEach((target) => {
          entryList.push(
            attackTarget(actor, target, {
              allies,
              rng,
              multiplier: 0.56,
              isAbility: true,
            })
          );
        });
        return {
          entries: entryList,
          text: `${actor.name} hurled ${actor.abilityName}, blasting ${primary.name} and splashing the enemy line.`,
        };
      }
      case "double-shot": {
        const firstTarget = chooseHostileTarget(actor, enemies, rng);
        if (!firstTarget) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const entries = [];
        const firstEntry = attackTarget(actor, firstTarget, {
          allies,
          rng,
          multiplier: 0.82,
          isAbility: true,
        });
        entries.push(firstEntry);
        const secondTarget = firstTarget.alive ? firstTarget : chooseHostileTarget(actor, enemies, rng);
        if (secondTarget) {
          entries.push(
            attackTarget(actor, secondTarget, {
              allies,
              rng,
              multiplier: 0.82,
              isAbility: true,
            })
          );
        }
        return {
          entries,
          text: `${actor.name} used ${actor.abilityName}, firing two quick shots.`,
        };
      }
      case "war-banner": {
        const entries = [];
        const target = chooseHostileTarget(actor, enemies, rng);
        if (target) {
          entries.push(
            attackTarget(actor, target, {
              allies,
              rng,
              multiplier: 1.12,
              isAbility: true,
            })
          );
        }
        getLivingUnits(allies).forEach((ally) => {
          const shieldAmount = grantShield(ally, actor.attack * 0.45 + 8);
          entries.push({
            targetId: ally.id,
            targetName: ally.name,
            type: "shield",
            amount: 0,
            rawAmount: 0,
            absorbed: 0,
            crit: false,
            shieldAmount,
            defeated: false,
          });
        });
        return {
          entries,
          text: `${actor.name} raised ${actor.abilityName}, striking forward and guarding the team.`,
        };
      }
      case "chain-lightning": {
        const primary = chooseHostileTarget(actor, enemies, rng);
        if (!primary) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const targets = [primary, ...getLivingUnits(enemies).filter((unit) => unit.id !== primary.id)];
        const multipliers = [1.2, 0.9, 0.74];
        const entries = targets.map((target, index) =>
          attackTarget(actor, target, {
            allies,
            rng,
            multiplier: multipliers[index] || 0.68,
            isAbility: true,
          })
        );
        return {
          entries,
          text: `${actor.name} unleashed ${actor.abilityName} across the whole enemy team.`,
        };
      }
      case "blood-lunge": {
        const target = chooseHostileTarget(actor, enemies, rng);
        if (!target) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const entry = attackTarget(actor, target, {
          allies,
          rng,
          multiplier: 1.38,
          isAbility: true,
          extraCritChance: 0.08,
        });
        const lifestealEntry = lifestealFromEntry(actor, entry);
        return {
          entries: lifestealEntry ? [entry, lifestealEntry] : [entry],
          text: `${actor.name} dove in with ${actor.abilityName}, carving ${target.name} for ${describeDamage(entry)}.`,
        };
      }
      case "lunar-volley": {
        const primary = chooseHostileTarget(actor, enemies, rng);
        if (!primary) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const entries = [
          attackTarget(actor, primary, {
            allies,
            rng,
            multiplier: 1.14,
            isAbility: true,
          }),
        ];
        const front = getFrontmost(enemies);
        if (front && front.id !== primary.id) {
          entries.push(
            attackTarget(actor, front, {
              allies,
              rng,
              multiplier: 0.72,
              isAbility: true,
            })
          );
        }
        return {
          entries,
          text: `${actor.name} used ${actor.abilityName}, pinning the key threat and clipping the front line.`,
        };
      }
      case "sun-blessing": {
        const target = getLowestHp(allies);
        if (!target || target.hp >= target.maxHp) {
          return resolveBasicAttack(actor, allies, enemies, rng);
        }
        const entry = healTarget(actor, target, {
          multiplier: 1.6,
          isAbility: true,
          extraShieldPct: 0.18,
        });
        return {
          entries: [entry],
          text: `${actor.name} cast ${actor.abilityName}, restoring ${entry.amount} HP to ${target.name}.`,
        };
      }
      case "colossus-quake": {
        const entries = [];
        const front = getFrontmost(enemies);
        if (front) {
          entries.push(
            attackTarget(actor, front, {
              allies,
              rng,
              multiplier: 1.25,
              isAbility: true,
            })
          );
        }
        getLivingUnits(enemies)
          .filter((unit) => !front || unit.id !== front.id)
          .forEach((target) => {
            entries.push(
              attackTarget(actor, target, {
                allies,
                rng,
                multiplier: 0.48,
                isAbility: true,
              })
            );
          });
        actor.tauntTurns = 2 + (actor.tauntDurationBonus || 0);
        const shieldAmount = grantShield(actor, actor.maxHp * 0.18);
        entries.push({
          targetId: actor.id,
          targetName: actor.name,
          type: "shield",
          amount: 0,
          rawAmount: 0,
          absorbed: 0,
          crit: false,
          shieldAmount,
          defeated: false,
        });
        return {
          entries,
          text: `${actor.name} slammed the lane with ${actor.abilityName}, shaking the entire field.`,
        };
      }
      default:
        return resolveBasicAttack(actor, allies, enemies, rng);
    }
  }

  function createSnapshot(playerTeam, enemyTeam) {
    const snapshotTeam = [0, 1, 2].map((slotIndex) => {
      const playerUnit = playerTeam.find((unit) => unit.slotIndex === slotIndex) || null;
      return playerUnit
        ? {
            id: playerUnit.id,
            name: playerUnit.name,
            rarity: playerUnit.rarity,
            classKey: playerUnit.classKey,
            level: playerUnit.level,
            abilityName: playerUnit.abilityName,
            passiveName: playerUnit.passiveName,
            itemName: playerUnit.itemName,
            maxHp: playerUnit.maxHp,
            hp: playerUnit.hp,
            shield: playerUnit.shield,
            attack: playerUnit.attack,
            defense: playerUnit.defense,
            speed: playerUnit.speed,
            critChance: playerUnit.critChance,
            critDamage: playerUnit.critDamage,
            alive: playerUnit.alive,
            bossUnit: playerUnit.bossUnit,
          }
        : null;
    });
    const snapshotEnemy = [0, 1, 2].map((slotIndex) => {
      const enemyUnit = enemyTeam.find((unit) => unit.slotIndex === slotIndex) || null;
      return enemyUnit
        ? {
            id: enemyUnit.id,
            name: enemyUnit.name,
            rarity: enemyUnit.rarity,
            classKey: enemyUnit.classKey,
            level: enemyUnit.level,
            abilityName: enemyUnit.abilityName,
            passiveName: enemyUnit.passiveName,
            itemName: enemyUnit.itemName,
            maxHp: enemyUnit.maxHp,
            hp: enemyUnit.hp,
            shield: enemyUnit.shield,
            attack: enemyUnit.attack,
            defense: enemyUnit.defense,
            speed: enemyUnit.speed,
            critChance: enemyUnit.critChance,
            critDamage: enemyUnit.critDamage,
            alive: enemyUnit.alive,
            bossUnit: enemyUnit.bossUnit,
          }
        : null;
    });

    return {
      player: snapshotTeam,
      enemy: snapshotEnemy,
    };
  }

  function resolveTurn(actor, allies, enemies, rng, playerTeam, enemyTeam) {
    const hadTauntBeforeAction = actor.tauntTurns > 0;
    const actionType = chooseAction(actor, allies, enemies);
    const actionTime = actor.nextActionAt;
    const resolution =
      actionType === "ability"
        ? resolveAbility(actor, allies, enemies, rng)
        : resolveBasicAttack(actor, allies, enemies, rng);

    actor.actionCount += 1;
    actor.nextActionAt = round(actor.nextActionAt + 100 / actor.speed, 3);

    if (actionType === "ability" && resolution.text.indexOf(actor.abilityName) !== -1) {
      actor.cooldownRemaining = actor.abilityCooldown;
    } else if (actor.cooldownRemaining > 0) {
      actor.cooldownRemaining -= 1;
    }

    if (hadTauntBeforeAction && actor.tauntTurns > 0) {
      actor.tauntTurns -= 1;
    }

    return createActionRecord(actor, actionTime, actionType, resolution.text, resolution.entries, playerTeam, enemyTeam);
  }

  function determineWinner(playerTeam, enemyTeam) {
    if (hasLivingUnits(playerTeam) && !hasLivingUnits(enemyTeam)) {
      return "player";
    }
    if (!hasLivingUnits(playerTeam) && hasLivingUnits(enemyTeam)) {
      return "enemy";
    }
    const playerHealth = sum(playerTeam, (unit) => (unit.alive ? unit.hp + unit.shield : 0));
    const enemyHealth = sum(enemyTeam, (unit) => (unit.alive ? unit.hp + unit.shield : 0));
    return playerHealth >= enemyHealth ? "player" : "enemy";
  }

  function simulateBattle(config) {
    const stage = config.run.stage;
    const encounter = config.enemyEncounter;
    const combinedBonuses = getCombinedUpgradeEffects(config.run, config.meta);
    const rng = createRng(config.seed);
    const playerTeam = compileTeam(config.playerTeam, "player", combinedBonuses);
    const enemyTeam = compileTeam(encounter.team, "enemy", { attackPct: 0, hpPct: 0, critChance: 0 });
    const startSnapshot = createSnapshot(playerTeam, enemyTeam);
    const actions = [];
    let turns = 0;

    while (hasLivingUnits(playerTeam) && hasLivingUnits(enemyTeam) && turns < 120) {
      const timeline = [...getLivingUnits(playerTeam), ...getLivingUnits(enemyTeam)].sort((left, right) => {
        if (left.nextActionAt !== right.nextActionAt) {
          return left.nextActionAt - right.nextActionAt;
        }
        if (left.speed !== right.speed) {
          return right.speed - left.speed;
        }
        if (left.team !== right.team) {
          return left.team === "player" ? -1 : 1;
        }
        return left.slotIndex - right.slotIndex;
      });

      const actor = timeline[0];
      const allies = actor.team === "player" ? playerTeam : enemyTeam;
      const enemies = actor.team === "player" ? enemyTeam : playerTeam;

      actions.push(resolveTurn(actor, allies, enemies, rng, playerTeam, enemyTeam));
      turns += 1;
    }

    const winner = determineWinner(playerTeam, enemyTeam);

    return {
      seed: config.seed,
      stage,
      isBoss: encounter.isBoss,
      encounterName: encounter.name,
      encounterDescription: encounter.description,
      encounterModifier: encounter.modifier,
      outcome: winner === "player" ? "victory" : "defeat",
      startSnapshot,
      finalSnapshot: createSnapshot(playerTeam, enemyTeam),
      actions,
      turnCount: turns,
      winner,
      playerSurvivors: getLivingUnits(playerTeam).length,
      enemySurvivors: getLivingUnits(enemyTeam).length,
    };
  }

  function buildBattlefieldPreview(runState, metaState) {
    if (!runState || !runState.currentEnemyTeam) {
      return {
        player: [null, null, null],
        enemy: [null, null, null],
      };
    }

    const combinedBonuses = getCombinedUpgradeEffects(runState, metaState);
    const playerTeam = compileTeam(runState.team, "player", combinedBonuses);
    const enemyTeam = compileTeam(runState.currentEnemyTeam.team, "enemy", { attackPct: 0, hpPct: 0, critChance: 0 });
    return createSnapshot(playerTeam, enemyTeam);
  }

  AutoBattle.battle = {
    simulateBattle,
    createSnapshot,
    buildBattlefieldPreview,
  };
})();
