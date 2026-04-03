(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const { clamp, createRng, createSeed, deepClone, weightedPick } = AutoBattle.utils;
  const { UNIT_TEMPLATES, createUnitInstance, getRarityData } = AutoBattle.units;

  const BOSS_ENCOUNTERS = {
    5: {
      key: "bone-cartel",
      name: "The Bone Cartel",
      description: "Collectors of old debts. They arrive light, sharp, and smug.",
      modifier: "Debt of Dust",
      team: [
        { templateId: "sellsword", name: "Bone Broker", levelBonus: 1, scale: { maxHp: 1.14, attack: 1.15, defense: 1.04, speed: 1.02 } },
        { templateId: "field-medic", name: "Grave Patcher", levelBonus: 1, scale: { maxHp: 1.1, attack: 1.08, defense: 1.04, speed: 1.04 } },
        { templateId: "shadow-knife", name: "Rib Collector", levelBonus: 1, scale: { maxHp: 1.06, attack: 1.16, defense: 1.02, speed: 1.08 } },
      ],
    },
    10: {
      key: "siege-golem",
      name: "Siege Golem",
      description: "A rolling monument of stone plating guarded by stubborn handlers.",
      modifier: "Siege Protocol",
      team: [
        { templateId: "iron-guard", name: "Rampart Warden", levelBonus: 2, scale: { maxHp: 1.18, attack: 1.09, defense: 1.16, speed: 1.02 } },
        { templateId: "ancient-colossus", name: "Siege Golem", levelBonus: 2, scale: { maxHp: 1.26, attack: 1.18, defense: 1.18, speed: 1.04 } },
        { templateId: "ember-scholar", name: "Fuse Adept", levelBonus: 2, scale: { maxHp: 1.08, attack: 1.18, defense: 1.02, speed: 1.04 } },
      ],
    },
    15: {
      key: "queen-of-embers",
      name: "Queen of Embers",
      description: "A court of blazing scholars turns the lane into a kiln.",
      modifier: "Ashen Court",
      team: [
        { templateId: "banner-knight", name: "Cinder Guard", levelBonus: 3, scale: { maxHp: 1.14, attack: 1.1, defense: 1.08, speed: 1.02 } },
        { templateId: "storm-caller", name: "Queen of Embers", levelBonus: 3, scale: { maxHp: 1.16, attack: 1.22, defense: 1.04, speed: 1.06 } },
        { templateId: "ember-scholar", name: "Ash Scribe", levelBonus: 3, scale: { maxHp: 1.1, attack: 1.17, defense: 1.02, speed: 1.05 } },
      ],
    },
    20: {
      key: "last-duelist",
      name: "The Last Duelist",
      description: "A perfect blade backed by disciplined support fire.",
      modifier: "Final Form",
      team: [
        { templateId: "moonshot-huntress", name: "Silver Witness", levelBonus: 3, scale: { maxHp: 1.1, attack: 1.14, defense: 1.04, speed: 1.05 } },
        { templateId: "blood-duelist", name: "The Last Duelist", levelBonus: 4, scale: { maxHp: 1.18, attack: 1.2, defense: 1.08, speed: 1.06 } },
        { templateId: "banner-knight", name: "Honor Marshal", levelBonus: 3, scale: { maxHp: 1.14, attack: 1.08, defense: 1.1, speed: 1.03 } },
      ],
    },
    25: {
      key: "void-choir",
      name: "Void Choir",
      description: "Three voices, one rhythm, and a whole lot of trouble.",
      modifier: "Harmonic Collapse",
      team: [
        { templateId: "storm-caller", name: "First Voice", levelBonus: 4, scale: { maxHp: 1.13, attack: 1.17, defense: 1.04, speed: 1.05 } },
        { templateId: "sun-priest", name: "Second Voice", levelBonus: 4, scale: { maxHp: 1.16, attack: 1.15, defense: 1.08, speed: 1.04 } },
        { templateId: "shadow-knife", name: "Third Voice", levelBonus: 4, scale: { maxHp: 1.1, attack: 1.19, defense: 1.02, speed: 1.08 } },
      ],
    },
    30: {
      key: "crown-of-dawn",
      name: "Crown of Dawn",
      description: "The final gauntlet, radiant and brutally efficient.",
      modifier: "Last Light",
      team: [
        { templateId: "ancient-colossus", name: "Dawn Bastion", levelBonus: 5, scale: { maxHp: 1.2, attack: 1.17, defense: 1.14, speed: 1.04 } },
        { templateId: "sun-priest", name: "Crown of Dawn", levelBonus: 5, scale: { maxHp: 1.18, attack: 1.2, defense: 1.1, speed: 1.06 } },
        { templateId: "moonshot-huntress", name: "Aurora Huntsman", levelBonus: 5, scale: { maxHp: 1.14, attack: 1.18, defense: 1.06, speed: 1.06 } },
      ],
    },
  };

  function isBossStage(stage) {
    return stage % 5 === 0;
  }

  function rarityStageWeight(rarity, stage) {
    if (rarity === "common") {
      return Math.max(16, 60 - stage * 1.4);
    }

    if (rarity === "rare") {
      return 18 + stage * 1.2;
    }

    if (rarity === "epic") {
      return stage < 7 ? 0 : 4 + (stage - 6) * 0.8;
    }

    return stage < 14 ? 0 : 1 + (stage - 13) * 0.35;
  }

  function createEnemyFromTemplate(config, stage, slotIndex) {
    const templateId = config.templateId || config.id;
    const unit = createUnitInstance(templateId, config.level || 1);
    const baseScale = {
      maxHp: 1 + (stage - 1) * 0.09 + slotIndex * 0.015,
      attack: 1 + (stage - 1) * 0.065 + slotIndex * 0.01,
      defense: 1 + (stage - 1) * 0.048,
      speed: 1 + Math.min(0.22, (stage - 1) * 0.008),
    };

    unit.name = config.name || unit.name;
    unit.enemyUnit = true;
    unit.bossUnit = Boolean(config.bossUnit);
    unit.flavor = config.flavor || unit.flavor;

    unit.derivedStats = {
      maxHp: Math.round(unit.derivedStats.maxHp * baseScale.maxHp * (config.scale?.maxHp || 1)),
      attack: Math.round(unit.derivedStats.attack * baseScale.attack * (config.scale?.attack || 1)),
      defense: Math.max(1, Math.round(unit.derivedStats.defense * baseScale.defense * (config.scale?.defense || 1))),
      speed: clamp(
        Math.round(unit.derivedStats.speed * baseScale.speed * (config.scale?.speed || 1)),
        5,
        28
      ),
      critChance: clamp(unit.derivedStats.critChance + (config.scale?.critChance || 0), 0.03, 0.45),
      critDamage: clamp(unit.derivedStats.critDamage + (config.scale?.critDamage || 0), 1.45, 2.5),
    };

    return unit;
  }

  function pickRegularTemplates(stage, runSeed) {
    const rng = createRng(createSeed("encounter-regular", runSeed, stage));
    const pool = UNIT_TEMPLATES.map((template) => ({
      template,
      weight: rarityStageWeight(template.rarity, stage) * getRarityData(template.rarity).shopWeight,
    })).filter((entry) => entry.weight > 0);
    const picks = [];
    const working = pool.slice();

    while (picks.length < 3 && working.length) {
      const choice = weightedPick(working, rng);
      if (!choice) {
        break;
      }
      picks.push(choice.template);
      const removeIndex = working.findIndex((entry) => entry.template.id === choice.template.id);
      working.splice(removeIndex, 1);
    }

    while (picks.length < 3) {
      picks.push(UNIT_TEMPLATES[rng.int(0, UNIT_TEMPLATES.length - 1)]);
    }

    return picks;
  }

  function generateRegularEncounter(stage, runSeed) {
    const rng = createRng(createSeed("encounter-flavor", runSeed, stage));
    const flavors = [
      "A hungry raiding party leans into quick pressure.",
      "A disciplined enemy squad waits for openings.",
      "These mercenaries have been scaling right alongside you.",
      "A mixed crew with enough tricks to punish sloppy target priority.",
    ];
    const templates = pickRegularTemplates(stage, runSeed);
    const team = templates.map((template, slotIndex) =>
      createEnemyFromTemplate(
        {
          templateId: template.id,
          level: 1 + Math.floor((stage - 1) / 3) + rng.int(0, 1),
        },
        stage,
        slotIndex
      )
    );

    return {
      stage,
      isBoss: false,
      key: `stage-${stage}`,
      name: `Stage ${stage} Skirmish`,
      description: rng.pick(flavors),
      modifier: `Enemy stats scale with stage ${stage}.`,
      team,
    };
  }

  function generateBossEncounter(stage) {
    const encounter = BOSS_ENCOUNTERS[stage];

    if (!encounter) {
      return generateRegularEncounter(stage, `boss-fallback-${stage}`);
    }

    const team = encounter.team.map((entry, slotIndex) =>
      createEnemyFromTemplate(
        {
          ...entry,
          level: 1 + Math.floor((stage - 1) / 3) + (entry.levelBonus || 0),
          bossUnit: slotIndex === 1,
        },
        stage,
        slotIndex
      )
    );

    return {
      stage,
      isBoss: true,
      key: encounter.key,
      name: encounter.name,
      description: encounter.description,
      modifier: encounter.modifier,
      team,
    };
  }

  function generateEncounter(stage, runSeed) {
    return isBossStage(stage) ? generateBossEncounter(stage, runSeed) : generateRegularEncounter(stage, runSeed);
  }

  function normalizeEncounter(rawEncounter, stage, runSeed) {
    if (!rawEncounter || !Array.isArray(rawEncounter.team) || rawEncounter.team.length !== 3) {
      return generateEncounter(stage, runSeed);
    }

    const safeStage = clamp(Number(rawEncounter.stage) || stage, 1, 30);
    const normalized = {
      stage: safeStage,
      isBoss: Boolean(rawEncounter.isBoss),
      key: rawEncounter.key || `stage-${safeStage}`,
      name: rawEncounter.name || `Stage ${safeStage}`,
      description: rawEncounter.description || "",
      modifier: rawEncounter.modifier || "",
      team: rawEncounter.team.map((unit, slotIndex) => {
        if (!unit || !unit.templateId || !unit.derivedStats) {
          return generateEncounter(safeStage, runSeed).team[slotIndex];
        }

        return {
          ...deepClone(unit),
          itemId: null,
          enemyUnit: true,
          bossUnit: Boolean(unit.bossUnit),
        };
      }),
    };

    return normalized;
  }

  AutoBattle.enemyGenerator = {
    BOSS_ENCOUNTERS,
    isBossStage,
    generateEncounter,
    normalizeEncounter,
  };
})();
