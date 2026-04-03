(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const { clamp, createRng, createSeed, deepClone, weightedPick } = AutoBattle.utils;
  const { UNIT_TEMPLATES, getRarityData } = AutoBattle.units;
  const { ITEM_TEMPLATES } = AutoBattle.items;

  const RUN_UPGRADES = {
    attack: {
      key: "attack",
      name: "Battle Drills",
      description: "Permanent for this run: +5% team attack.",
      step: 0.05,
      baseCost: 6,
      maxRank: 6,
    },
    hp: {
      key: "hp",
      name: "Reinforced Armor",
      description: "Permanent for this run: +5% team HP.",
      step: 0.05,
      baseCost: 6,
      maxRank: 6,
    },
    gold: {
      key: "gold",
      name: "Lucky Ledger",
      description: "Permanent for this run: +5% gold gains.",
      step: 0.05,
      baseCost: 5,
      maxRank: 5,
    },
    crit: {
      key: "crit",
      name: "Sharpened Instincts",
      description: "Permanent for this run: +3% crit chance.",
      step: 0.03,
      baseCost: 7,
      maxRank: 5,
    },
  };

  const META_UPGRADES = {
    startingGold: {
      key: "startingGold",
      name: "Travel Purse",
      description: "Future runs start with +1 gold per rank.",
      step: 1,
      baseCost: 4,
      maxRank: 6,
    },
    hp: {
      key: "hp",
      name: "Legacy Vitality",
      description: "All future runs gain +2% team HP per rank.",
      step: 0.02,
      baseCost: 5,
      maxRank: 6,
    },
    attack: {
      key: "attack",
      name: "Legacy Arms",
      description: "All future runs gain +2% team attack per rank.",
      step: 0.02,
      baseCost: 5,
      maxRank: 6,
    },
    gold: {
      key: "gold",
      name: "Legacy Commerce",
      description: "All future runs gain +2% gold income per rank.",
      step: 0.02,
      baseCost: 4,
      maxRank: 6,
    },
    crit: {
      key: "crit",
      name: "Legacy Precision",
      description: "All future runs gain +1% crit chance per rank.",
      step: 0.01,
      baseCost: 6,
      maxRank: 5,
    },
  };

  const RARITY_LEVELUP_MOD = {
    common: 0,
    rare: 1,
    epic: 3,
    legendary: 5,
  };

  function getRecruitLevelForStage(stage) {
    return clamp(1 + Math.floor((Math.max(1, stage) - 1) / 4), 1, 8);
  }

  function defaultTeamUpgradeRanks() {
    return {
      attack: 0,
      hp: 0,
      gold: 0,
      crit: 0,
    };
  }

  function defaultMetaUpgradeRanks() {
    return {
      startingGold: 0,
      hp: 0,
      attack: 0,
      gold: 0,
      crit: 0,
    };
  }

  function getRecruitWeight(template, stage) {
    const rarityWeight = getRarityData(template.rarity).shopWeight;
    let stageWeight = 1;

    if (template.rarity === "common") {
      stageWeight = Math.max(0.45, 1.1 - stage * 0.02);
    } else if (template.rarity === "rare") {
      stageWeight = 0.7 + stage * 0.03;
    } else if (template.rarity === "epic") {
      stageWeight = stage < 7 ? 0.2 : 0.5 + (stage - 6) * 0.03;
    } else if (template.rarity === "legendary") {
      stageWeight = stage < 12 ? 0.08 : 0.2 + (stage - 11) * 0.02;
    }

    return rarityWeight * stageWeight;
  }

  function pickRecruitOffers(runState, phaseIndex) {
    const rng = createRng(createSeed("shop-recruits", runState.seed, runState.stage, phaseIndex));
    const recruitLevel = getRecruitLevelForStage(runState.stage);
    const pool = UNIT_TEMPLATES.map((template) => ({
      template,
      weight: getRecruitWeight(template, runState.stage),
    })).filter((entry) => entry.weight > 0);
    const picks = [];
    const working = pool.slice();

    while (picks.length < 3 && working.length) {
      const selected = weightedPick(working, rng);
      if (!selected) {
        break;
      }
      const offerIndex = picks.length;
      picks.push({
        offerId: `recruit-${phaseIndex}-${offerIndex}`,
        templateId: selected.template.id,
        level: recruitLevel,
        cost: getRarityData(selected.template.rarity).recruitCost,
      });
      const removeIndex = working.findIndex((entry) => entry.template.id === selected.template.id);
      working.splice(removeIndex, 1);
    }

    return picks;
  }

  function pickItemOffers(runState, phaseIndex) {
    const rng = createRng(createSeed("shop-items", runState.seed, runState.stage, phaseIndex));
    const pool = ITEM_TEMPLATES.slice();
    const offers = [];

    while (offers.length < 2 && pool.length) {
      const item = pool.splice(rng.int(0, pool.length - 1), 1)[0];
      offers.push({
        offerId: `item-${phaseIndex}-${offers.length}`,
        itemId: item.id,
        cost: item.cost,
      });
    }

    return offers;
  }

  function createShopState(runState, options) {
    const phaseIndex = Number(options?.phaseIndex || runState.shop?.phaseIndex || 1);
    const rerollCost = Number(options?.rerollCost || 1);
    return {
      recruitOffers: pickRecruitOffers(runState, phaseIndex),
      itemOffers: pickItemOffers(runState, phaseIndex),
      rerollCost,
      phaseIndex,
    };
  }

  function refreshShopForNewPhase(runState) {
    const phaseIndex = (runState.shop?.phaseIndex || 0) + 1;
    return createShopState(runState, { phaseIndex, rerollCost: 1 });
  }

  function rerollShop(runState) {
    const phaseIndex = (runState.shop?.phaseIndex || 0) + 1;
    const nextCost = (runState.shop?.rerollCost || 1) + 1;
    return createShopState(runState, { phaseIndex, rerollCost: nextCost });
  }

  function getLevelUpCost(unit) {
    return 4 + (unit?.level || 1) * 3 + (RARITY_LEVELUP_MOD[unit?.rarity] || 0);
  }

  function getRunUpgradeDefinition(key) {
    return RUN_UPGRADES[key] || null;
  }

  function getMetaUpgradeDefinition(key) {
    return META_UPGRADES[key] || null;
  }

  function getRunUpgradeCost(key, rank) {
    const upgrade = getRunUpgradeDefinition(key);
    return upgrade ? upgrade.baseCost + rank * 4 : Infinity;
  }

  function getMetaUpgradeCost(key, rank) {
    const upgrade = getMetaUpgradeDefinition(key);
    return upgrade ? upgrade.baseCost + rank * 4 : Infinity;
  }

  function getRunUpgradeEffects(ranks) {
    const safeRanks = { ...defaultTeamUpgradeRanks(), ...(ranks || {}) };
    return {
      attackPct: safeRanks.attack * RUN_UPGRADES.attack.step,
      hpPct: safeRanks.hp * RUN_UPGRADES.hp.step,
      goldPct: safeRanks.gold * RUN_UPGRADES.gold.step,
      critChance: safeRanks.crit * RUN_UPGRADES.crit.step,
    };
  }

  function getMetaUpgradeEffects(ranks) {
    const safeRanks = { ...defaultMetaUpgradeRanks(), ...(ranks || {}) };
    return {
      startingGold: safeRanks.startingGold * META_UPGRADES.startingGold.step,
      hpPct: safeRanks.hp * META_UPGRADES.hp.step,
      attackPct: safeRanks.attack * META_UPGRADES.attack.step,
      goldPct: safeRanks.gold * META_UPGRADES.gold.step,
      critChance: safeRanks.crit * META_UPGRADES.crit.step,
    };
  }

  function getCombinedUpgradeEffects(runState, metaState) {
    const runEffects = getRunUpgradeEffects(runState?.teamUpgrades);
    const metaEffects = getMetaUpgradeEffects(metaState?.upgrades);

    return {
      startingGold: metaEffects.startingGold,
      attackPct: runEffects.attackPct + metaEffects.attackPct,
      hpPct: runEffects.hpPct + metaEffects.hpPct,
      goldPct: runEffects.goldPct + metaEffects.goldPct,
      critChance: runEffects.critChance + metaEffects.critChance,
    };
  }

  function getVictoryReward(stage, isBoss, runState, metaState) {
    const baseReward = 6 + stage * 2 + (isBoss ? 8 : 0);
    const goldMultiplier = 1 + getCombinedUpgradeEffects(runState, metaState).goldPct;
    return Math.max(1, Math.round(baseReward * goldMultiplier));
  }

  function getDefeatReward(stage, isBoss, defeatCount, runState, metaState) {
    const victoryReward = getVictoryReward(stage, isBoss, runState, metaState);
    const diminished = 0.35 / Math.max(1, defeatCount);
    return Math.max(2, Math.round(victoryReward * diminished));
  }

  function describeRankValue(value, key) {
    if (key === "startingGold") {
      return `+${value} start gold`;
    }

    return `+${Math.round(value * 100)}%`;
  }

  AutoBattle.shop = {
    RUN_UPGRADES,
    META_UPGRADES,
    defaultTeamUpgradeRanks,
    defaultMetaUpgradeRanks,
    createShopState,
    refreshShopForNewPhase,
    rerollShop,
    getLevelUpCost,
    getRunUpgradeDefinition,
    getMetaUpgradeDefinition,
    getRunUpgradeCost,
    getMetaUpgradeCost,
    getRunUpgradeEffects,
    getMetaUpgradeEffects,
    getCombinedUpgradeEffects,
    getVictoryReward,
    getDefeatReward,
    describeRankValue,
    getRecruitLevelForStage,
  };
})();
