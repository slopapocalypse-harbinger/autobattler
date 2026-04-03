(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const { deepClone } = AutoBattle.utils;

  const ITEM_TEMPLATES = [
    {
      id: "iron-shield",
      name: "Iron Shield",
      cost: 5,
      description: "Plain, heavy, and annoyingly effective.",
      statBonuses: { maxHp: 18, defense: 3 },
      tooltip: "+18 HP, +3 defense.",
    },
    {
      id: "keen-dagger",
      name: "Keen Dagger",
      cost: 5,
      description: "Makes every opening look a little wider.",
      statBonuses: { attack: 4, critChance: 0.08 },
      tooltip: "+4 attack, +8% crit chance.",
    },
    {
      id: "healing-charm",
      name: "Healing Charm",
      cost: 6,
      description: "A small ward that turns grit into staying power.",
      statBonuses: { maxHp: 14, healPower: 0.18 },
      tooltip: "+14 HP, +18% healing done.",
    },
    {
      id: "longbow-string",
      name: "Longbow String",
      cost: 6,
      description: "Tightens every shot and quickens every follow-up.",
      statBonuses: { attack: 4, speed: 4 },
      tooltip: "+4 attack, +4 speed.",
    },
    {
      id: "arcane-orb",
      name: "Arcane Orb",
      cost: 7,
      description: "A humming core of stored spell heat.",
      statBonuses: { attack: 6, abilityPower: 0.14 },
      tooltip: "+6 attack, +14% ability power.",
    },
  ];

  const ITEM_MAP = Object.fromEntries(ITEM_TEMPLATES.map((item) => [item.id, item]));

  function getItem(itemId) {
    return ITEM_MAP[itemId] || null;
  }

  function getItemList() {
    return ITEM_TEMPLATES.map((item) => deepClone(item));
  }

  AutoBattle.items = {
    ITEM_TEMPLATES,
    getItem,
    getItemList,
  };
})();
