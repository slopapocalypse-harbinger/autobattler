(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const { clamp, createSeed, deepClone } = AutoBattle.utils;
  const units = AutoBattle.units;
  const shop = AutoBattle.shop;
  const enemyGenerator = AutoBattle.enemyGenerator;

  const RUN_VERSION = 1;
  const META_VERSION = 1;
  const listeners = new Set();

  const state = {
    screen: "menu",
    run: null,
    meta: null,
    modal: null,
  };

  function createDefaultSettings() {
    return {
      battleSpeed: 1,
      screenShake: true,
      autoScrollLog: true,
      confirmReplace: true,
    };
  }

  function createDefaultMeta() {
    return {
      version: META_VERSION,
      legacyShards: 0,
      upgrades: shop.defaultMetaUpgradeRanks(),
      settings: createDefaultSettings(),
      stats: {
        completedRuns: 0,
        bestStage: 0,
        totalWins: 0,
        totalLosses: 0,
        lastRunSummary: null,
      },
    };
  }

  function getStartingGold(metaState) {
    const metaEffects = shop.getMetaUpgradeEffects(metaState?.upgrades);
    return 12 + metaEffects.startingGold;
  }

  function createDefaultRun(metaState) {
    const run = {
      version: RUN_VERSION,
      seed: `run-${Date.now()}`,
      status: "active",
      gold: getStartingGold(metaState),
      stage: 1,
      winStreak: 0,
      battleAttempts: {},
      team: units.getStarterTeam(),
      teamUpgrades: shop.defaultTeamUpgradeRanks(),
      shop: {
        recruitOffers: [],
        itemOffers: [],
        rerollCost: 1,
        phaseIndex: 0,
      },
      currentEnemyTeam: null,
      lastBattle: null,
      settings: {
        ...createDefaultSettings(),
        ...(metaState?.settings || {}),
      },
    };

    run.currentEnemyTeam = enemyGenerator.generateEncounter(run.stage, run.seed);
    run.shop = shop.refreshShopForNewPhase(run);
    return run;
  }

  function normalizeTeam(rawTeam) {
    const starter = units.getStarterTeam();
    if (!Array.isArray(rawTeam) || !rawTeam.length) {
      return starter;
    }

    return rawTeam.slice(0, 3).map((unit, index) => {
      if (!unit) {
        return starter[index] || null;
      }
      return units.refreshUnit(unit);
    });
  }

  function migrateMetaState(rawMeta) {
    const defaultMeta = createDefaultMeta();
    if (!rawMeta || typeof rawMeta !== "object") {
      return defaultMeta;
    }

    return {
      version: META_VERSION,
      legacyShards: Math.max(0, Number(rawMeta.legacyShards) || 0),
      upgrades: {
        ...defaultMeta.upgrades,
        ...(rawMeta.upgrades || {}),
      },
      settings: {
        ...defaultMeta.settings,
        ...(rawMeta.settings || {}),
      },
      stats: {
        ...defaultMeta.stats,
        ...(rawMeta.stats || {}),
      },
    };
  }

  function migrateRunState(rawRun, metaState) {
    if (!rawRun || typeof rawRun !== "object") {
      return null;
    }

    const defaultRun = createDefaultRun(metaState);
    const safeRun = {
      version: RUN_VERSION,
      seed: rawRun.seed || defaultRun.seed,
      status: rawRun.status || "active",
      gold: Math.max(0, Number(rawRun.gold) || 0),
      stage: clamp(Number(rawRun.stage) || 1, 1, 30),
      winStreak: Math.max(0, Number(rawRun.winStreak) || 0),
      battleAttempts: typeof rawRun.battleAttempts === "object" && rawRun.battleAttempts ? rawRun.battleAttempts : {},
      team: normalizeTeam(rawRun.team),
      teamUpgrades: {
        ...shop.defaultTeamUpgradeRanks(),
        ...(rawRun.teamUpgrades || {}),
      },
      shop: rawRun.shop && typeof rawRun.shop === "object" ? rawRun.shop : deepClone(defaultRun.shop),
      currentEnemyTeam: enemyGenerator.normalizeEncounter(rawRun.currentEnemyTeam, Number(rawRun.stage) || 1, rawRun.seed || defaultRun.seed),
      lastBattle: rawRun.lastBattle || null,
      settings: {
        ...createDefaultSettings(),
        ...(metaState?.settings || {}),
        ...(rawRun.settings || {}),
      },
    };

    if (!safeRun.currentEnemyTeam || safeRun.currentEnemyTeam.stage !== safeRun.stage) {
      safeRun.currentEnemyTeam = enemyGenerator.generateEncounter(safeRun.stage, safeRun.seed);
    }

    if (!safeRun.shop?.recruitOffers?.length || !safeRun.shop?.itemOffers?.length) {
      safeRun.shop = shop.refreshShopForNewPhase(safeRun);
    }

    return safeRun;
  }

  function subscribe(listener) {
    listeners.add(listener);
    return function unsubscribe() {
      listeners.delete(listener);
    };
  }

  function notify(reason) {
    listeners.forEach((listener) => listener(getState(), reason));
  }

  function getState() {
    return state;
  }

  function persist() {
    if (AutoBattle.save) {
      AutoBattle.save.saveMetaState(state.meta);
      AutoBattle.save.saveRunState(state.run);
    }
  }

  function setScreen(screen) {
    state.screen = screen;
    state.modal = null;
    notify("screen");
  }

  function ensurePreparedRun() {
    if (!state.run) {
      return;
    }
    if (!state.run.currentEnemyTeam || state.run.currentEnemyTeam.stage !== state.run.stage) {
      state.run.currentEnemyTeam = enemyGenerator.generateEncounter(state.run.stage, state.run.seed);
    }
    if (!state.run.shop || !Array.isArray(state.run.shop.recruitOffers) || !Array.isArray(state.run.shop.itemOffers)) {
      state.run.shop = shop.refreshShopForNewPhase(state.run);
    }
  }

  function boot(loadedMeta, loadedRun) {
    state.meta = migrateMetaState(loadedMeta);
    state.run = migrateRunState(loadedRun, state.meta);
    ensurePreparedRun();
    notify("boot");
  }

  function startNewRun() {
    state.run = createDefaultRun(state.meta);
    persist();
    setScreen("game");
    notify("new-run");
    return {
      ok: true,
      message: "New run started. Stage 1 is waiting.",
      tone: "success",
    };
  }

  function continueRun() {
    if (!state.run) {
      return {
        ok: false,
        message: "No run to continue yet.",
        tone: "danger",
      };
    }

    setScreen("game");
    return {
      ok: true,
    };
  }

  function openMetaShop() {
    setScreen("meta");
    return { ok: true };
  }

  function backToMenu() {
    setScreen("menu");
    return { ok: true };
  }

  function resetAllData() {
    state.run = null;
    state.meta = createDefaultMeta();
    state.screen = "menu";
    state.modal = null;
    if (AutoBattle.save) {
      AutoBattle.save.clearAllData();
    }
    notify("reset");
    return {
      ok: true,
      message: "All save data was reset.",
      tone: "danger",
    };
  }

  function openRecruitModal(offerId) {
    state.modal = {
      type: "recruit",
      offerId,
    };
    notify("modal");
  }

  function openItemModal(offerId) {
    state.modal = {
      type: "item",
      offerId,
    };
    notify("modal");
  }

  function closeModal() {
    state.modal = null;
    notify("modal");
  }

  function spendGold(amount) {
    state.run.gold = Math.max(0, state.run.gold - amount);
  }

  function findRecruitOffer(offerId) {
    return state.run?.shop?.recruitOffers?.find((offer) => offer.offerId === offerId) || null;
  }

  function findItemOffer(offerId) {
    return state.run?.shop?.itemOffers?.find((offer) => offer.offerId === offerId) || null;
  }

  function purchaseRecruit(offerId, slotIndex) {
    if (!state.run) {
      return { ok: false, message: "Start a run first.", tone: "danger" };
    }

    const offer = findRecruitOffer(offerId);
    if (!offer) {
      return { ok: false, message: "That recruit offer is gone.", tone: "danger" };
    }
    if (state.run.gold < offer.cost) {
      return { ok: false, message: "Not enough gold for that recruit.", tone: "danger" };
    }
    if (slotIndex < 0 || slotIndex > 2) {
      return { ok: false, message: "Pick a valid slot.", tone: "danger" };
    }

    const newUnit = units.createUnitInstance(offer.templateId, offer.level || 1);
    state.run.team[slotIndex] = newUnit;
    spendGold(offer.cost);
    state.run.shop.recruitOffers = state.run.shop.recruitOffers.filter((entry) => entry.offerId !== offerId);
    state.modal = null;
    persist();
    notify("recruit");
    return {
      ok: true,
      message: `${newUnit.name} joined the team.`,
      tone: "success",
    };
  }

  function purchaseItem(offerId, slotIndex) {
    if (!state.run) {
      return { ok: false, message: "Start a run first.", tone: "danger" };
    }

    const offer = findItemOffer(offerId);
    if (!offer) {
      return { ok: false, message: "That item offer is gone.", tone: "danger" };
    }
    if (state.run.gold < offer.cost) {
      return { ok: false, message: "Not enough gold for that item.", tone: "danger" };
    }
    const unit = state.run.team[slotIndex];
    if (!unit) {
      return { ok: false, message: "That slot is empty.", tone: "danger" };
    }

    unit.itemId = offer.itemId;
    spendGold(offer.cost);
    state.run.shop.itemOffers = state.run.shop.itemOffers.filter((entry) => entry.offerId !== offerId);
    state.modal = null;
    persist();
    notify("item");
    return {
      ok: true,
      message: `${unit.name} equipped a new item.`,
      tone: "success",
    };
  }

  function purchaseLevelUp(slotIndex) {
    if (!state.run) {
      return { ok: false, message: "Start a run first.", tone: "danger" };
    }
    const unit = state.run.team[slotIndex];
    if (!unit) {
      return { ok: false, message: "That slot is empty.", tone: "danger" };
    }
    const cost = shop.getLevelUpCost(unit);
    if (state.run.gold < cost) {
      return { ok: false, message: "Not enough gold to level up.", tone: "danger" };
    }

    spendGold(cost);
    state.run.team[slotIndex] = units.levelUpUnit(unit);
    persist();
    notify("level");
    return {
      ok: true,
      message: `${state.run.team[slotIndex].name} reached level ${state.run.team[slotIndex].level}.`,
      tone: "success",
    };
  }

  function purchaseRunUpgrade(key) {
    if (!state.run) {
      return { ok: false, message: "Start a run first.", tone: "danger" };
    }
    const upgrade = shop.getRunUpgradeDefinition(key);
    const rank = state.run.teamUpgrades[key] || 0;
    if (!upgrade) {
      return { ok: false, message: "Unknown upgrade.", tone: "danger" };
    }
    if (rank >= upgrade.maxRank) {
      return { ok: false, message: `${upgrade.name} is already maxed.`, tone: "danger" };
    }
    const cost = shop.getRunUpgradeCost(key, rank);
    if (state.run.gold < cost) {
      return { ok: false, message: "Not enough gold for that upgrade.", tone: "danger" };
    }

    spendGold(cost);
    state.run.teamUpgrades[key] = rank + 1;
    persist();
    notify("run-upgrade");
    return {
      ok: true,
      message: `${upgrade.name} improved to rank ${rank + 1}.`,
      tone: "success",
    };
  }

  function purchaseMetaUpgrade(key) {
    const upgrade = shop.getMetaUpgradeDefinition(key);
    if (!upgrade) {
      return { ok: false, message: "Unknown meta upgrade.", tone: "danger" };
    }
    const rank = state.meta.upgrades[key] || 0;
    if (rank >= upgrade.maxRank) {
      return { ok: false, message: `${upgrade.name} is already maxed.`, tone: "danger" };
    }
    const cost = shop.getMetaUpgradeCost(key, rank);
    if (state.meta.legacyShards < cost) {
      return { ok: false, message: "Not enough Legacy Shards.", tone: "danger" };
    }

    state.meta.legacyShards -= cost;
    state.meta.upgrades[key] = rank + 1;
    persist();
    notify("meta-upgrade");
    return {
      ok: true,
      message: `${upgrade.name} improved to rank ${rank + 1}.`,
      tone: "success",
    };
  }

  function rerollShop() {
    if (!state.run) {
      return { ok: false, message: "Start a run first.", tone: "danger" };
    }
    const cost = state.run.shop?.rerollCost || 1;
    if (state.run.gold < cost) {
      return { ok: false, message: "Not enough gold to reroll the shop.", tone: "danger" };
    }

    spendGold(cost);
    state.run.shop = shop.rerollShop(state.run);
    persist();
    notify("reroll");
    return {
      ok: true,
      message: `Shop rerolled for ${cost} gold.`,
      tone: "success",
    };
  }

  function setBattleSpeed(value) {
    if (!state.run) {
      return { ok: false };
    }
    state.run.settings.battleSpeed = clamp(Number(value) || 1, 1, 4);
    state.meta.settings.battleSpeed = state.run.settings.battleSpeed;
    persist();
    notify("settings");
    return { ok: true };
  }

  function setSetting(key, value) {
    if (!state.run) {
      return { ok: false };
    }
    state.run.settings[key] = value;
    state.meta.settings[key] = value;
    persist();
    notify("settings");
    return { ok: true };
  }

  function countStageLosses(stage) {
    const entry = state.run?.battleAttempts?.[stage];
    return entry?.losses || 0;
  }

  function recordStageOutcome(stage, won) {
    const key = String(stage);
    const existing = state.run.battleAttempts[key] || { total: 0, wins: 0, losses: 0 };
    existing.total += 1;
    if (won) {
      existing.wins += 1;
    } else {
      existing.losses += 1;
    }
    state.run.battleAttempts[key] = existing;
    return existing;
  }

  function calculateShardReward(stagesCleared, retireMultiplier) {
    const bossesCleared = Math.floor(stagesCleared / 5);
    const total = Math.round((stagesCleared * 1.6 + bossesCleared * 4 + stagesCleared * 0.25) * retireMultiplier);
    return Math.max(stagesCleared > 0 ? 4 : 0, total);
  }

  function finalizeRun(options) {
    if (!state.run) {
      return null;
    }

    const stagesCleared = options.completed ? 30 : Math.max(0, state.run.stage - 1);
    const rewardMultiplier = options.retired ? 0.75 : 1;
    const legacyShards = calculateShardReward(stagesCleared, rewardMultiplier);
    const summary = {
      result: options.completed ? "Cleared Stage 30" : options.retired ? "Retired" : "Run Ended",
      stagesCleared,
      legacyShards,
      bossesCleared: Math.floor(stagesCleared / 5),
      losses: Object.values(state.run.battleAttempts).reduce((count, entry) => count + (entry.losses || 0), 0),
      when: new Date().toISOString(),
    };

    state.meta.legacyShards += legacyShards;
    state.meta.stats.completedRuns += options.completed ? 1 : 0;
    state.meta.stats.bestStage = Math.max(state.meta.stats.bestStage, stagesCleared);
    state.meta.stats.lastRunSummary = summary;
    state.run = null;
    persist();
    notify("run-ended");
    return summary;
  }

  function startBattle() {
    if (!state.run) {
      return { ok: false, message: "Start a run first.", tone: "danger" };
    }

    ensurePreparedRun();
    const stage = state.run.stage;
    const existingAttempts = state.run.battleAttempts[String(stage)] || { total: 0 };
    const battleSeed = createSeed(state.run.seed, "battle", stage, existingAttempts.total + 1);
    const battleData = AutoBattle.battle.simulateBattle({
      seed: battleSeed,
      run: state.run,
      meta: state.meta,
      playerTeam: state.run.team,
      enemyEncounter: state.run.currentEnemyTeam,
    });
    const won = battleData.outcome === "victory";
    const attemptRecord = recordStageOutcome(stage, won);
    const encounter = state.run.currentEnemyTeam;
    let reward = 0;
    let endedRun = null;

    if (won) {
      reward = shop.getVictoryReward(stage, encounter.isBoss, state.run, state.meta);
      state.run.gold += reward;
      state.run.winStreak += 1;
      state.meta.stats.totalWins += 1;
      battleData.reward = reward;
      battleData.rewardType = "gold";

      if (stage >= 30) {
        endedRun = finalizeRun({ completed: true, retired: false });
      } else {
        state.run.stage += 1;
        state.run.currentEnemyTeam = enemyGenerator.generateEncounter(state.run.stage, state.run.seed);
        state.run.shop = shop.refreshShopForNewPhase(state.run);
      }
    } else {
      reward = shop.getDefeatReward(stage, encounter.isBoss, attemptRecord.losses, state.run, state.meta);
      state.run.gold += reward;
      state.run.winStreak = 0;
      state.meta.stats.totalLosses += 1;
      battleData.reward = reward;
      battleData.rewardType = "gold";
      state.run.shop = shop.refreshShopForNewPhase(state.run);
    }

    battleData.attemptNumber = attemptRecord.total;
    battleData.stage = stage;
    battleData.endSummary = endedRun;
    battleData.outcomeBanner = won
      ? `Victory! +${reward} gold`
      : `Defeat. You still earn +${reward} gold`;

    if (state.run) {
      state.run.lastBattle = battleData;
      persist();
      notify("battle");
    } else {
      AutoBattle.save.saveMetaState(state.meta);
      AutoBattle.save.saveRunState(null);
      notify("battle-ended-run");
    }

    return {
      ok: true,
      battleData,
      message: battleData.outcomeBanner,
      tone: won ? "success" : "danger",
    };
  }

  function retireRun() {
    if (!state.run) {
      return { ok: false, message: "No run to retire.", tone: "danger" };
    }

    const summary = finalizeRun({ completed: false, retired: true });
    setScreen("menu");
    return {
      ok: true,
      message: `Run retired. You earned ${summary.legacyShards} Legacy Shards.`,
      tone: "success",
    };
  }

  AutoBattle.gameState = {
    RUN_VERSION,
    META_VERSION,
    state,
    getState,
    subscribe,
    boot,
    persist,
    createDefaultSettings,
    createDefaultRun,
    createDefaultMeta,
    migrateRunState,
    migrateMetaState,
    startNewRun,
    continueRun,
    openMetaShop,
    backToMenu,
    resetAllData,
    openRecruitModal,
    openItemModal,
    closeModal,
    purchaseRecruit,
    purchaseItem,
    purchaseLevelUp,
    purchaseRunUpgrade,
    purchaseMetaUpgrade,
    rerollShop,
    setBattleSpeed,
    setSetting,
    startBattle,
    retireRun,
  };
})();
