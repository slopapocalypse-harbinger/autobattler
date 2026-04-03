(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const { clamp, deepClone, uid } = AutoBattle.utils;

  const RARITIES = {
    common: {
      id: "common",
      label: "Common",
      color: "var(--common)",
      recruitCost: 4,
      statFactor: 1,
      shopWeight: 56,
    },
    rare: {
      id: "rare",
      label: "Rare",
      color: "var(--rare)",
      recruitCost: 6,
      statFactor: 1.08,
      shopWeight: 29,
    },
    epic: {
      id: "epic",
      label: "Epic",
      color: "var(--epic)",
      recruitCost: 9,
      statFactor: 1.18,
      shopWeight: 11,
    },
    legendary: {
      id: "legendary",
      label: "Legendary",
      color: "var(--legendary)",
      recruitCost: 12,
      statFactor: 1.32,
      shopWeight: 4,
    },
  };

  const CLASSES = {
    tank: { id: "tank", label: "Tank" },
    warrior: { id: "warrior", label: "Warrior" },
    rogue: { id: "rogue", label: "Rogue" },
    mage: { id: "mage", label: "Mage" },
    healer: { id: "healer", label: "Healer" },
    archer: { id: "archer", label: "Archer" },
  };

  const UNIT_TEMPLATES = [
    {
      id: "iron-guard",
      name: "Iron Guard",
      classKey: "tank",
      rarity: "common",
      flavor: "A patient wall of steel who wins fights by refusing to move.",
      baseStats: { hp: 82, attack: 10, defense: 8, speed: 8, critChance: 0.05, critDamage: 1.6 },
      growth: { hp: 14, attack: 2.2, defense: 1.4, speed: 0.15 },
      ability: {
        key: "shield-wall",
        name: "Shield Wall",
        cooldown: 3,
        description: "Gain a shield equal to 30% max HP and Taunt enemies for 2 turns.",
      },
      passive: {
        key: "iron-resolve",
        name: "Iron Resolve",
        description: "Starts with 12% bonus max HP.",
      },
    },
    {
      id: "sellsword",
      name: "Sellsword",
      classKey: "warrior",
      rarity: "common",
      flavor: "No oath, no banner, just reliable blade work.",
      baseStats: { hp: 68, attack: 14, defense: 5, speed: 10, critChance: 0.07, critDamage: 1.65 },
      growth: { hp: 12, attack: 3.1, defense: 1.05, speed: 0.25 },
      ability: {
        key: "power-strike",
        name: "Power Strike",
        cooldown: 2,
        description: "A heavy melee hit for 1.6x attack power against the front line.",
      },
      passive: {
        key: "clean-finish",
        name: "Clean Finish",
        description: "Deals 10% more damage to healthy enemies.",
      },
    },
    {
      id: "field-medic",
      name: "Field Medic",
      classKey: "healer",
      rarity: "common",
      flavor: "Keeps the squad on its feet with stubborn battlefield triage.",
      baseStats: { hp: 58, attack: 11, defense: 4, speed: 10, critChance: 0.04, critDamage: 1.5 },
      growth: { hp: 11, attack: 2.1, defense: 0.9, speed: 0.25 },
      ability: {
        key: "first-aid",
        name: "First Aid",
        cooldown: 2,
        description: "Heal the lowest-HP ally for 1.35x attack power.",
      },
      passive: {
        key: "steady-hands",
        name: "Steady Hands",
        description: "All healing done is increased by 18%.",
      },
    },
    {
      id: "shadow-knife",
      name: "Shadow Knife",
      classKey: "rogue",
      rarity: "rare",
      flavor: "Fast enough to be seen twice, trusted once.",
      baseStats: { hp: 54, attack: 15, defense: 3, speed: 15, critChance: 0.18, critDamage: 1.9 },
      growth: { hp: 9, attack: 3.2, defense: 0.8, speed: 0.42 },
      ability: {
        key: "backstab",
        name: "Backstab",
        cooldown: 2,
        description: "Strike the weakest enemy. Deals bonus damage if they are below half HP.",
      },
      passive: {
        key: "shadow-instinct",
        name: "Shadow Instinct",
        description: "Gains 8% crit chance and prefers wounded targets.",
      },
    },
    {
      id: "ember-scholar",
      name: "Ember Scholar",
      classKey: "mage",
      rarity: "rare",
      flavor: "Every duel is a field test for new fire formulas.",
      baseStats: { hp: 52, attack: 17, defense: 3, speed: 11, critChance: 0.08, critDamage: 1.7 },
      growth: { hp: 9, attack: 3.4, defense: 0.8, speed: 0.25 },
      ability: {
        key: "fireball",
        name: "Fireball",
        cooldown: 2,
        description: "Blast a random enemy and splash nearby foes for reduced damage.",
      },
      passive: {
        key: "kindled-mind",
        name: "Kindled Mind",
        description: "Ability damage is increased by 14%.",
      },
    },
    {
      id: "longshot-ranger",
      name: "Longshot Ranger",
      classKey: "archer",
      rarity: "rare",
      flavor: "Picks the biggest threat, then keeps hitting it.",
      baseStats: { hp: 60, attack: 14, defense: 4, speed: 12, critChance: 0.09, critDamage: 1.75 },
      growth: { hp: 10, attack: 2.9, defense: 1, speed: 0.3 },
      ability: {
        key: "double-shot",
        name: "Double Shot",
        cooldown: 2,
        description: "Fire two quick shots at the enemy with the highest attack.",
      },
      passive: {
        key: "long-sight",
        name: "Long Sight",
        description: "Starts each battle with +6 speed.",
      },
    },
    {
      id: "banner-knight",
      name: "Banner Knight",
      classKey: "tank",
      rarity: "epic",
      flavor: "Marches with a rallying standard and a shield that never seems to crack.",
      baseStats: { hp: 86, attack: 13, defense: 8, speed: 9, critChance: 0.06, critDamage: 1.65 },
      growth: { hp: 15, attack: 2.8, defense: 1.5, speed: 0.22 },
      ability: {
        key: "war-banner",
        name: "War Banner",
        cooldown: 3,
        description: "Strike the front line and grant the team a fresh guard shield.",
      },
      passive: {
        key: "banner-aura",
        name: "Banner Aura",
        description: "All allies gain 5% attack while this unit lives.",
      },
    },
    {
      id: "storm-caller",
      name: "Storm Caller",
      classKey: "mage",
      rarity: "epic",
      flavor: "Collects thunder in the palms and spends it recklessly.",
      baseStats: { hp: 56, attack: 20, defense: 3, speed: 12, critChance: 0.09, critDamage: 1.72 },
      growth: { hp: 10, attack: 3.8, defense: 0.8, speed: 0.28 },
      ability: {
        key: "chain-lightning",
        name: "Chain Lightning",
        cooldown: 3,
        description: "Arc lightning through the whole enemy team with the first hit strongest.",
      },
      passive: {
        key: "charged-core",
        name: "Charged Core",
        description: "Abilities gain 18% extra damage.",
      },
    },
    {
      id: "blood-duelist",
      name: "Blood Duelist",
      classKey: "rogue",
      rarity: "epic",
      flavor: "Smiles only when the wager is dangerous.",
      baseStats: { hp: 60, attack: 18, defense: 4, speed: 14, critChance: 0.16, critDamage: 2 },
      growth: { hp: 10, attack: 3.5, defense: 1, speed: 0.36 },
      ability: {
        key: "blood-lunge",
        name: "Blood Lunge",
        cooldown: 2,
        description: "Dive the weakest foe for a crit-heavy strike that restores health on critical hits.",
      },
      passive: {
        key: "duelist-thirst",
        name: "Duelist's Thirst",
        description: "Critical hits restore 20% of damage dealt as HP.",
      },
    },
    {
      id: "moonshot-huntress",
      name: "Moonshot Huntress",
      classKey: "archer",
      rarity: "epic",
      flavor: "Draws silent volleys that land exactly where the moonlight points.",
      baseStats: { hp: 62, attack: 17, defense: 4, speed: 13, critChance: 0.12, critDamage: 1.95 },
      growth: { hp: 10, attack: 3.3, defense: 1, speed: 0.34 },
      ability: {
        key: "lunar-volley",
        name: "Lunar Volley",
        cooldown: 3,
        description: "A precise volley that strikes the highest-attack enemy and clips the front line.",
      },
      passive: {
        key: "moon-edge",
        name: "Moon Edge",
        description: "Gains 15% critical damage and 4 speed.",
      },
    },
    {
      id: "sun-priest",
      name: "Sun Priest",
      classKey: "healer",
      rarity: "legendary",
      flavor: "Turns every recovery spell into a brief miracle.",
      baseStats: { hp: 66, attack: 18, defense: 5, speed: 11, critChance: 0.06, critDamage: 1.7 },
      growth: { hp: 11, attack: 3.3, defense: 1.1, speed: 0.28 },
      ability: {
        key: "sun-blessing",
        name: "Sun Blessing",
        cooldown: 2,
        description: "A powerful heal that also grants a radiant shield.",
      },
      passive: {
        key: "radiant-overflow",
        name: "Radiant Overflow",
        description: "Heals grant a shield equal to 20% of the amount restored.",
      },
    },
    {
      id: "ancient-colossus",
      name: "Ancient Colossus",
      classKey: "tank",
      rarity: "legendary",
      flavor: "A walking siege wall that treats incoming damage as a suggestion.",
      baseStats: { hp: 104, attack: 16, defense: 10, speed: 7, critChance: 0.04, critDamage: 1.65 },
      growth: { hp: 17, attack: 3.1, defense: 1.8, speed: 0.12 },
      ability: {
        key: "colossus-quake",
        name: "Colossus Quake",
        cooldown: 3,
        description: "Smash the front line, chip the whole enemy team, and renew Taunt.",
      },
      passive: {
        key: "living-fortress",
        name: "Living Fortress",
        description: "Starts with a shield equal to 12% max HP and Taunt lasts 1 extra turn.",
      },
    },
  ];

  const UNIT_TEMPLATE_MAP = Object.fromEntries(UNIT_TEMPLATES.map((template) => [template.id, template]));

  function scaleStat(baseValue, growthValue, level, multiplier) {
    return Math.round((baseValue + growthValue * Math.max(0, level - 1)) * multiplier);
  }

  function getRarityData(rarity) {
    return RARITIES[rarity] || RARITIES.common;
  }

  function getClassData(classKey) {
    return CLASSES[classKey] || { id: classKey, label: classKey };
  }

  function getTemplate(templateId) {
    return UNIT_TEMPLATE_MAP[templateId] || null;
  }

  function calculateDerivedStats(templateId, level) {
    const template = getTemplate(templateId);
    if (!template) {
      return null;
    }

    const rarity = getRarityData(template.rarity);
    const multiplier = rarity.statFactor;
    const stats = {
      maxHp: scaleStat(template.baseStats.hp, template.growth.hp, level, multiplier),
      attack: scaleStat(template.baseStats.attack, template.growth.attack, level, multiplier),
      defense: scaleStat(template.baseStats.defense, template.growth.defense, level, multiplier),
      speed: clamp(
        Math.round((template.baseStats.speed + template.growth.speed * Math.max(0, level - 1)) * multiplier),
        4,
        30
      ),
      critChance: clamp(template.baseStats.critChance + Math.max(0, level - 1) * 0.003, 0, 0.5),
      critDamage: clamp(template.baseStats.critDamage + Math.max(0, level - 1) * 0.015, 1.4, 2.5),
    };

    return stats;
  }

  function createUnitInstance(templateId, level = 1) {
    const template = getTemplate(templateId);
    const safeLevel = clamp(level || 1, 1, 20);

    if (!template) {
      throw new Error(`Unknown unit template: ${templateId}`);
    }

    return {
      id: uid("unit"),
      templateId: template.id,
      name: template.name,
      classKey: template.classKey,
      rarity: template.rarity,
      level: safeLevel,
      baseStats: deepClone(template.baseStats),
      derivedStats: calculateDerivedStats(template.id, safeLevel),
      passiveKey: template.passive.key,
      abilityKey: template.ability.key,
      itemId: null,
      flavor: template.flavor,
    };
  }

  function refreshUnit(unit) {
    if (!unit) {
      return null;
    }

    const template = getTemplate(unit.templateId);
    if (!template) {
      return null;
    }

    const refreshed = {
      id: unit.id || uid("unit"),
      templateId: template.id,
      name: template.name,
      classKey: template.classKey,
      rarity: template.rarity,
      level: clamp(Number(unit.level) || 1, 1, 20),
      baseStats: deepClone(template.baseStats),
      derivedStats: calculateDerivedStats(template.id, clamp(Number(unit.level) || 1, 1, 20)),
      passiveKey: template.passive.key,
      abilityKey: template.ability.key,
      itemId: unit.itemId || null,
      flavor: template.flavor,
    };

    return refreshed;
  }

  function levelUpUnit(unit) {
    const nextUnit = refreshUnit({
      ...unit,
      level: clamp((unit.level || 1) + 1, 1, 20),
    });
    return nextUnit;
  }

  function getStarterTeam() {
    return [
      createUnitInstance("iron-guard", 1),
      createUnitInstance("sellsword", 1),
      createUnitInstance("field-medic", 1),
    ];
  }

  function getTemplateList() {
    return UNIT_TEMPLATES.map((template) => deepClone(template));
  }

  AutoBattle.units = {
    RARITIES,
    CLASSES,
    UNIT_TEMPLATES,
    getTemplateList,
    getTemplate,
    getRarityData,
    getClassData,
    calculateDerivedStats,
    createUnitInstance,
    refreshUnit,
    levelUpUnit,
    getStarterTeam,
  };
})();
