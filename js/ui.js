(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const { escapeHtml, formatPercent, formatNumber, titleCase } = AutoBattle.utils;
  const { getTemplate, getRarityData, getClassData, calculateDerivedStats } = AutoBattle.units;
  const { getItem } = AutoBattle.items;
  const shop = AutoBattle.shop;

  const refs = {};
  let previousGold = null;
  let goldFlashUntil = 0;
  let playback = null;
  let playbackTimer = null;

  function init() {
    refs.menuScreen = document.getElementById("menu-screen");
    refs.metaScreen = document.getElementById("meta-screen");
    refs.gameScreen = document.getElementById("game-screen");
    refs.menuRunSummary = document.getElementById("menu-run-summary");
    refs.menuMetaSummary = document.getElementById("menu-meta-summary");
    refs.menuLastRun = document.getElementById("menu-last-run");
    refs.metaCurrencyBadge = document.getElementById("meta-currency-badge");
    refs.metaSummary = document.getElementById("meta-summary");
    refs.metaUpgrades = document.getElementById("meta-upgrades");
    refs.statusBar = document.getElementById("status-bar");
    refs.teamPanel = document.getElementById("team-panel");
    refs.battlePanel = document.getElementById("battle-panel");
    refs.shopPanel = document.getElementById("shop-panel");
    refs.logPanel = document.getElementById("log-panel");
    refs.toastLayer = document.getElementById("toast-layer");
    refs.modalLayer = document.getElementById("modal-layer");
  }

  function setActiveScreen(screen) {
    refs.menuScreen.classList.toggle("screen--active", screen === "menu");
    refs.metaScreen.classList.toggle("screen--active", screen === "meta");
    refs.gameScreen.classList.toggle("screen--active", screen === "game");
  }

  function summaryCard(label, value, hint) {
    return `
      <div class="summary-card">
        <div>
          <strong>${escapeHtml(value)}</strong>
          <div class="muted">${escapeHtml(label)}</div>
        </div>
        <span>${escapeHtml(hint || "")}</span>
      </div>
    `;
  }

  function getCurrentPlaybackSpeed() {
    const state = AutoBattle.gameState.getState();
    return state.run?.settings?.battleSpeed || state.meta?.settings?.battleSpeed || 1;
  }

  function getPlaybackDelay() {
    const speed = getCurrentPlaybackSpeed();
    if (speed >= 4) {
      return 180;
    }
    if (speed >= 2) {
      return 360;
    }
    return 740;
  }

  function renderMenu(state) {
    const continueButton = refs.menuScreen.querySelector('[data-action="continue-run"]');
    if (continueButton) {
      continueButton.disabled = !state.run;
    }

    refs.menuRunSummary.innerHTML = state.run
      ? [
          summaryCard("Current Stage", `Stage ${state.run.stage}`, state.run.currentEnemyTeam?.isBoss ? "Boss fight" : "Skirmish"),
          summaryCard("Gold", `${formatNumber(state.run.gold)} gold`, `Win streak ${state.run.winStreak}`),
          summaryCard("Enemy", state.run.currentEnemyTeam?.name || "Unknown", state.run.currentEnemyTeam?.modifier || ""),
          summaryCard("Shop Reroll", `${state.run.shop?.rerollCost || 1} gold`, "Resets after battle"),
        ].join("")
      : `<div class="empty-state">No active run yet. Start a new run and your progress will auto-save.</div>`;

    refs.menuMetaSummary.innerHTML = [
      summaryCard("Legacy Shards", `${formatNumber(state.meta.legacyShards)}`, "Permanent currency"),
      summaryCard("Best Stage", `Stage ${state.meta.stats.bestStage || 0}`, "Across all runs"),
      summaryCard("Completed Runs", `${formatNumber(state.meta.stats.completedRuns || 0)}`, "Cleared stage 30"),
      summaryCard(
        "Lifetime Record",
        `${formatNumber(state.meta.stats.totalWins || 0)}W / ${formatNumber(state.meta.stats.totalLosses || 0)}L`,
        "Battle results"
      ),
    ].join("");

    const lastRun = state.meta.stats.lastRunSummary;
    refs.menuLastRun.innerHTML = lastRun
      ? [
          summaryCard("Result", lastRun.result, `${lastRun.stagesCleared} stages cleared`),
          summaryCard("Legacy Shards", `${formatNumber(lastRun.legacyShards)}`, `${lastRun.bossesCleared} bosses beaten`),
          summaryCard("Losses", `${formatNumber(lastRun.losses)}`, "Across the run"),
          summaryCard("When", new Date(lastRun.when).toLocaleDateString(), "Stored locally"),
        ].join("")
      : `<div class="empty-state">Your next finished run will leave a summary here.</div>`;
  }

  function renderMeta(state) {
    refs.metaCurrencyBadge.innerHTML = `<strong>${formatNumber(state.meta.legacyShards)}</strong> Legacy Shards`;
    refs.metaSummary.innerHTML = [
      summaryCard("Best Stage", `Stage ${state.meta.stats.bestStage || 0}`, "Highest clear"),
      summaryCard("Completed Runs", `${formatNumber(state.meta.stats.completedRuns || 0)}`, "Stage 30 clears"),
      summaryCard("Attack Bonus", formatPercent(shop.getMetaUpgradeEffects(state.meta.upgrades).attackPct), "Across future runs"),
      summaryCard("HP Bonus", formatPercent(shop.getMetaUpgradeEffects(state.meta.upgrades).hpPct), "Across future runs"),
    ].join("");

    refs.metaUpgrades.innerHTML = Object.values(shop.META_UPGRADES)
      .map((upgrade) => {
        const rank = state.meta.upgrades[upgrade.key] || 0;
        const cost = shop.getMetaUpgradeCost(upgrade.key, rank);
        const isMaxed = rank >= upgrade.maxRank;
        return `
          <article class="upgrade-card">
            <div class="upgrade-row">
              <div>
                <h4>${escapeHtml(upgrade.name)}</h4>
                <p class="muted">${escapeHtml(upgrade.description)}</p>
              </div>
              <div class="tag">Rank ${rank}/${upgrade.maxRank}</div>
            </div>
            <div class="offer-meta">
              <span class="resource-pill">
                <strong>${escapeHtml(shop.describeRankValue(upgrade.step * rank, upgrade.key))}</strong>
                Current
              </span>
              <span class="resource-pill">
                <strong>${formatNumber(cost)}</strong>
                Cost
              </span>
            </div>
            <div class="upgrade-card__footer">
              <button
                class="btn btn--primary"
                data-action="buy-meta-upgrade"
                data-upgrade-key="${escapeHtml(upgrade.key)}"
                ${isMaxed || state.meta.legacyShards < cost ? "disabled" : ""}
              >
                ${isMaxed ? "Maxed" : "Buy Upgrade"}
              </button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function getPreview(state) {
    if (playback) {
      return playback.currentSnapshot;
    }
    if (!state.run) {
      return { player: [null, null, null], enemy: [null, null, null] };
    }
    return AutoBattle.battle.buildBattlefieldPreview(state.run, state.meta);
  }

  function getActionState(unitId) {
    if (!playback || !playback.lastAction) {
      return {
        acting: false,
        targeted: false,
        shake: false,
        popups: [],
      };
    }

    const acting = playback.lastAction.actorId === unitId;
    const relatedEntries = playback.lastAction.entries.filter((entry) => entry.targetId === unitId);
    return {
      acting,
      targeted: relatedEntries.length > 0,
      shake: AutoBattle.gameState.getState().run?.settings?.screenShake !== false && relatedEntries.some((entry) => entry.type === "damage" && entry.amount >= 14),
      popups: relatedEntries.flatMap((entry) => {
        if (entry.type === "heal" && entry.amount > 0) {
          return [
            {
              kind: "heal",
              label: `+${entry.amount}`,
            },
            ...(entry.shieldAmount
              ? [
                  {
                    kind: "shield",
                    label: `+${entry.shieldAmount} shield`,
                  },
                ]
              : []),
          ];
        }
        if (entry.type === "shield" && entry.shieldAmount > 0) {
          return [
            {
              kind: "shield",
              label: `+${entry.shieldAmount} shield`,
            },
          ];
        }
        if (entry.type === "damage") {
          if (entry.amount > 0) {
            return [
              {
                kind: "damage",
                label: `${entry.crit ? "Crit " : ""}-${entry.amount}`,
              },
              ...(entry.absorbed
                ? [
                    {
                      kind: "shield",
                      label: `${entry.absorbed} blocked`,
                    },
                  ]
                : []),
            ];
          }
          if (entry.absorbed > 0) {
            return [
              {
                kind: "shield",
                label: `${entry.absorbed} blocked`,
              },
            ];
          }
        }
        return [];
      }),
    };
  }

  function renderBattleCard(unit, side) {
    if (!unit) {
      return `<article class="battle-card battle-card--empty"><div class="empty-state">Empty slot</div></article>`;
    }

    const actionState = getActionState(unit.id);
    const rarity = getRarityData(unit.rarity);
    const classData = getClassData(unit.classKey);
    const hpRatio = unit.maxHp ? Math.max(0, unit.hp / unit.maxHp) : 0;
    const shieldRatio = unit.maxHp ? Math.min(1, unit.shield / unit.maxHp) : 0;
    const tooltip = `${unit.name}\n${classData.label} ${rarity.label}\nAbility: ${unit.abilityName}\nPassive: ${unit.passiveName}`;

    return `
      <article
        class="battle-card ${actionState.acting ? "is-acting" : ""} ${actionState.targeted ? "is-targeted" : ""} ${actionState.shake ? "is-shaking" : ""} ${unit.alive ? "" : "is-defeated"}"
        data-tooltip="${escapeHtml(tooltip)}"
      >
        ${actionState.popups
          .map(
            (popup) =>
              `<div class="floating-number is-${escapeHtml(popup.kind)}">${escapeHtml(popup.label)}</div>`
          )
          .join("")}
        <div class="card-topline">
          <div>
            <h4>${escapeHtml(unit.name)}</h4>
            <div class="muted">Lv ${unit.level}</div>
          </div>
          <div class="offer-meta">
            <span class="rarity-pill rarity-pill--${escapeHtml(unit.rarity)}">${escapeHtml(rarity.label)}</span>
            <span class="class-pill class-pill--${escapeHtml(unit.classKey)}">${escapeHtml(classData.label)}</span>
          </div>
        </div>
        <div class="rarity-bar rarity-bar--${escapeHtml(unit.rarity)}"></div>
        <div class="hp-bar"><div class="hp-bar__fill" style="width: ${Math.max(0, hpRatio * 100)}%"></div></div>
        <div class="muted">${side === "enemy" ? "Enemy" : "Ally"} HP ${Math.max(0, unit.hp)} / ${unit.maxHp}</div>
        <div class="shield-bar"><div class="shield-bar__fill" style="width: ${Math.max(0, shieldRatio * 100)}%"></div></div>
        <div class="unit-stats">
          <span class="stat-chip">ATK ${unit.attack}</span>
          <span class="stat-chip">DEF ${unit.defense}</span>
          <span class="stat-chip">SPD ${unit.speed}</span>
        </div>
        <div class="battle-card__footer">
          <span>${escapeHtml(unit.abilityName)}</span>
          <span>${formatPercent(unit.critChance)} crit</span>
        </div>
      </article>
    `;
  }

  function renderBattlePanel(state) {
    const preview = getPreview(state);
    const activeEncounter = playback ? playback.battleData : state.run?.currentEnemyTeam;
    const lastBattle = playback ? playback.battleData : state.run?.lastBattle;
    const bannerClass = playback
      ? `battle-banner ${playback.battleData.isBoss ? "is-boss" : ""} ${playback.finished ? `is-${playback.battleData.outcome}` : ""}`
      : `battle-banner ${state.run?.currentEnemyTeam?.isBoss ? "is-boss" : ""}`;
    const bannerTitle = playback
      ? playback.battleData.encounterName
      : state.run?.currentEnemyTeam?.name || "Prepare For Battle";
    const bannerBody = playback
      ? playback.finished
        ? playback.battleData.outcomeBanner || playback.battleData.outcome
        : `Resolving ${playback.battleData.turnCount}-turn battle log...`
      : state.run?.currentEnemyTeam?.description || "Your next enemy lineup is ready.";
    const modifierText = playback
      ? playback.battleData.encounterModifier
      : state.run?.currentEnemyTeam?.modifier || "";
    const lastSummary =
      !playback && lastBattle
        ? `<div class="battle-banner ${lastBattle.outcome === "victory" ? "is-victory" : "is-defeat"}"><strong>Last Battle:</strong> ${escapeHtml(
            lastBattle.outcomeBanner || lastBattle.outcome
          )}</div>`
        : "";

    refs.battlePanel.innerHTML = `
      <div class="${bannerClass}">
        <div class="panel-head">
          <h3 class="section-title">${escapeHtml(bannerTitle)}</h3>
          <div class="offer-meta">
            ${activeEncounter?.isBoss ? `<span class="boss-pill">Boss Stage</span>` : `<span class="tag">Battle Preview</span>`}
            ${modifierText ? `<span class="tag">${escapeHtml(modifierText)}</span>` : ""}
          </div>
        </div>
        <div><strong>${escapeHtml(bannerBody)}</strong></div>
      </div>
      ${lastSummary}
      <div class="battlefield">
        <div class="battle-row">
          <div class="row-label">
            <span class="tag">Enemy Line</span>
            <span class="muted">${escapeHtml(playback ? playback.battleData.encounterDescription || "" : activeEncounter?.description || "")}</span>
          </div>
          <div class="battle-row__cards">
            ${preview.enemy.map((unit) => renderBattleCard(unit, "enemy")).join("")}
          </div>
        </div>
        <div class="battle-row">
          <div class="row-label">
            <span class="tag">Your Team</span>
            <span class="muted">Frontline slots are fixed for this MVP.</span>
          </div>
          <div class="battle-row__cards battle-row__cards--player">
            ${preview.player.map((unit) => renderBattleCard(unit, "player")).join("")}
          </div>
        </div>
      </div>
    `;
  }

  function getUnitTooltip(unit, template, item, previewUnit) {
    return [
      unit.flavor || template.flavor,
      `Ability: ${template.ability.name} - ${template.ability.description}`,
      `Passive: ${template.passive.name} - ${template.passive.description}`,
      item ? `Item: ${item.name} - ${item.tooltip}` : "Item: Empty slot",
      previewUnit ? `Crit ${formatPercent(previewUnit.critChance)} / Crit Damage ${formatPercent(previewUnit.critDamage - 1)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  function renderTeamPanel(state) {
    if (!state.run) {
      refs.teamPanel.innerHTML = `
        <div class="panel-head">
          <h3 class="section-title">Team</h3>
          <span class="tag">Run Complete</span>
        </div>
        <div class="empty-state">Your team will appear here once a run is active.</div>
      `;
      return;
    }

    const preview = AutoBattle.battle.buildBattlefieldPreview(state.run, state.meta);
    refs.teamPanel.innerHTML = `
      <div class="panel-head">
        <h3 class="section-title">Team Management</h3>
        <span class="tag">3 Active Slots</span>
      </div>
      <div class="helper-copy">Recruits replace a slot. Items can be swapped one at a time.</div>
      <div class="team-stack">
        ${state.run.team
          .map((unit, slotIndex) => {
            if (!unit) {
              return `<article class="team-card is-empty"><div class="empty-copy">Empty slot ${slotIndex + 1}</div></article>`;
            }

            const previewUnit = preview.player[slotIndex];
            const template = getTemplate(unit.templateId);
            const rarity = getRarityData(unit.rarity);
            const classData = getClassData(unit.classKey);
            const item = unit.itemId ? getItem(unit.itemId) : null;
            const tooltip = getUnitTooltip(unit, template, item, previewUnit);

            return `
              <article class="team-card" data-tooltip="${escapeHtml(tooltip)}">
                <div class="team-card__header">
                  <div>
                    <h4>${escapeHtml(unit.name)}</h4>
                    <div class="muted">Slot ${slotIndex + 1} • Lv ${unit.level}</div>
                  </div>
                  <div class="offer-meta">
                    <span class="rarity-pill rarity-pill--${escapeHtml(unit.rarity)}">${escapeHtml(rarity.label)}</span>
                    <span class="class-pill class-pill--${escapeHtml(unit.classKey)}">${escapeHtml(classData.label)}</span>
                  </div>
                </div>
                <div class="rarity-bar rarity-bar--${escapeHtml(unit.rarity)}"></div>
                <div class="unit-stats">
                  <span class="stat-chip" data-tooltip="Effective HP with your current team bonuses.">HP ${previewUnit.maxHp}</span>
                  <span class="stat-chip" data-tooltip="Effective attack with run and meta upgrades.">ATK ${previewUnit.attack}</span>
                  <span class="stat-chip">DEF ${previewUnit.defense}</span>
                  <span class="stat-chip">SPD ${previewUnit.speed}</span>
                </div>
                <div class="ability-row">
                  <span class="ability-chip" data-tooltip="${escapeHtml(template.ability.description)}">${escapeHtml(template.ability.name)}</span>
                  <span class="ability-chip" data-tooltip="${escapeHtml(template.passive.description)}">${escapeHtml(template.passive.name)}</span>
                  <span class="ability-chip" data-tooltip="${escapeHtml(item?.tooltip || "No item equipped.")}">${escapeHtml(item?.name || "No Item")}</span>
                </div>
                <div class="battle-card__footer">
                  <span>${formatPercent(previewUnit.critChance)} crit</span>
                  <span>${escapeHtml(unit.flavor)}</span>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderOfferCard(offer, type) {
    if (type === "recruit") {
      const template = getTemplate(offer.templateId);
      const offerStats = calculateDerivedStats(template.id, offer.level || 1);
      const rarity = getRarityData(template.rarity);
      const classData = getClassData(template.classKey);
      return `
        <article class="offer-card">
          <div class="offer-card__header">
            <div>
              <h4>${escapeHtml(template.name)}</h4>
              <p class="muted">${escapeHtml(template.flavor)}</p>
            </div>
            <div class="offer-card__cost">${formatNumber(offer.cost)} gold</div>
          </div>
          <div class="offer-meta">
            <span class="rarity-pill rarity-pill--${escapeHtml(template.rarity)}">${escapeHtml(rarity.label)}</span>
            <span class="class-pill class-pill--${escapeHtml(template.classKey)}">${escapeHtml(classData.label)}</span>
            <span class="tag">Joins at Lv ${offer.level || 1}</span>
          </div>
          <div class="unit-stats">
            <span class="stat-chip">HP ${offerStats.maxHp}</span>
            <span class="stat-chip">ATK ${offerStats.attack}</span>
            <span class="stat-chip">DEF ${offerStats.defense}</span>
            <span class="stat-chip">SPD ${offerStats.speed}</span>
          </div>
          <div class="ability-row">
            <span class="ability-chip" data-tooltip="${escapeHtml(template.ability.description)}">${escapeHtml(template.ability.name)}</span>
            <span class="ability-chip" data-tooltip="${escapeHtml(template.passive.description)}">${escapeHtml(template.passive.name)}</span>
          </div>
          <div class="offer-card__footer">
            <span>${formatPercent(offerStats.critChance)} crit</span>
            <button class="btn btn--primary btn--tiny" data-action="buy-recruit" data-offer-id="${escapeHtml(offer.offerId)}">Recruit</button>
          </div>
        </article>
      `;
    }

    const item = getItem(offer.itemId);
    return `
      <article class="offer-card">
        <div class="offer-card__header">
          <div>
            <h4>${escapeHtml(item.name)}</h4>
            <p class="muted">${escapeHtml(item.description)}</p>
          </div>
          <div class="offer-card__cost">${formatNumber(offer.cost)} gold</div>
        </div>
        <div class="ability-row">
          <span class="ability-chip" data-tooltip="${escapeHtml(item.tooltip)}">${escapeHtml(item.tooltip)}</span>
        </div>
        <div class="offer-card__footer">
          <span>Equip on one unit</span>
          <button class="btn btn--primary btn--tiny" data-action="buy-item" data-offer-id="${escapeHtml(offer.offerId)}">Buy Item</button>
        </div>
      </article>
    `;
  }

  function renderShopPanel(state) {
    if (!state.run) {
      refs.shopPanel.innerHTML = `
        <div class="panel-head">
          <h3 class="section-title">Shop</h3>
          <span class="tag">Waiting</span>
        </div>
        <div class="empty-state">Start a run to open the shop and prep your team.</div>
      `;
      return;
    }

    const combinedEffects = shop.getCombinedUpgradeEffects(state.run, state.meta);
    refs.shopPanel.innerHTML = `
      <div class="panel-head">
        <h3 class="section-title">Shop & Upgrades</h3>
        <button class="btn btn--tiny" data-action="reroll-shop">Reroll (${state.run.shop.rerollCost}g)</button>
      </div>
      <div class="resource-strip">
        <span class="resource-pill"><strong>${formatPercent(combinedEffects.attackPct)}</strong> Attack Bonus</span>
        <span class="resource-pill"><strong>${formatPercent(combinedEffects.hpPct)}</strong> HP Bonus</span>
        <span class="resource-pill"><strong>${formatPercent(combinedEffects.goldPct)}</strong> Gold Gain</span>
        <span class="resource-pill"><strong>${formatPercent(combinedEffects.critChance)}</strong> Crit Bonus</span>
      </div>

      <section class="shop-section">
        <div class="shop-section__head">
          <h3>Recruit Offers</h3>
          <span class="helper-copy">Replacing units is part of the run plan.</span>
        </div>
        <div class="offer-stack">
          ${state.run.shop.recruitOffers.map((offer) => renderOfferCard(offer, "recruit")).join("") || `<div class="empty-state">Recruit offers sold out for this phase.</div>`}
        </div>
      </section>

      <section class="shop-section">
        <div class="shop-section__head">
          <h3>Item Rack</h3>
          <span class="helper-copy">Each unit can hold exactly one item.</span>
        </div>
        <div class="offer-stack">
          ${state.run.shop.itemOffers.map((offer) => renderOfferCard(offer, "item")).join("") || `<div class="empty-state">No more items this phase.</div>`}
        </div>
      </section>

      <section class="shop-section">
        <div class="shop-section__head">
          <h3>Level Ups</h3>
          <span class="helper-copy">Costs scale with unit level and rarity.</span>
        </div>
        <div class="upgrade-list">
          ${state.run.team
            .map((unit, slotIndex) => {
              const cost = shop.getLevelUpCost(unit);
              return `
                <article class="upgrade-card">
                  <div class="upgrade-row">
                    <div>
                      <h4>${escapeHtml(unit.name)}</h4>
                      <p class="muted">Raise this unit from level ${unit.level} to ${unit.level + 1}.</p>
                    </div>
                    <div class="tag">${formatNumber(cost)} gold</div>
                  </div>
                  <div class="upgrade-card__footer">
                    <button class="btn btn--primary btn--tiny" data-action="buy-level" data-slot-index="${slotIndex}" ${state.run.gold < cost ? "disabled" : ""}>
                      Level Up
                    </button>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      </section>

      <section class="shop-section">
        <div class="shop-section__head">
          <h3>Run Upgrades</h3>
          <span class="helper-copy">Loss rewards get smaller on repeated defeats at the same stage.</span>
        </div>
        <div class="upgrade-list">
          ${Object.values(shop.RUN_UPGRADES)
            .map((upgrade) => {
              const rank = state.run.teamUpgrades[upgrade.key] || 0;
              const cost = shop.getRunUpgradeCost(upgrade.key, rank);
              const isMaxed = rank >= upgrade.maxRank;
              return `
                <article class="upgrade-card">
                  <div class="upgrade-row">
                    <div>
                      <h4>${escapeHtml(upgrade.name)}</h4>
                      <p class="muted">${escapeHtml(upgrade.description)}</p>
                    </div>
                    <div class="tag">Rank ${rank}/${upgrade.maxRank}</div>
                  </div>
                  <div class="offer-meta">
                    <span class="resource-pill"><strong>${formatNumber(cost)}</strong> Cost</span>
                    <span class="resource-pill"><strong>${escapeHtml(shop.describeRankValue(upgrade.step * rank, upgrade.key))}</strong> Current</span>
                  </div>
                  <div class="upgrade-card__footer">
                    <button class="btn btn--primary btn--tiny" data-action="buy-run-upgrade" data-upgrade-key="${escapeHtml(upgrade.key)}" ${isMaxed || state.run.gold < cost ? "disabled" : ""}>
                      ${isMaxed ? "Maxed" : "Buy Upgrade"}
                    </button>
                  </div>
                </article>
              `;
            })
            .join("")}
        </div>
      </section>
    `;
  }

  function renderLogEntries(actions) {
    if (!actions || !actions.length) {
      return `<div class="battle-log__empty">No battle log yet. Start a fight to populate this panel.</div>`;
    }

    return actions
      .map((action) => {
        const toneClass = action.text?.startsWith("Victory")
          ? "log-entry--victory"
          : action.text?.startsWith("Defeat")
          ? "log-entry--defeat"
          : "log-entry--system";
        return `
          <article class="log-entry ${toneClass}">
            <strong>${escapeHtml(action.actorName || "System")}</strong>
            <div class="muted">t=${action.time || 0}</div>
            <div>${escapeHtml(action.text || "")}</div>
          </article>
        `;
      })
      .join("");
  }

  function renderLogPanel(state) {
    const lastBattle = playback ? playback.battleData : state.run?.lastBattle;
    const logActions = playback ? playback.visibleLogs : lastBattle?.actions || [];
    const activeSettings = state.run?.settings || state.meta?.settings || {};
    const speed = activeSettings.battleSpeed || 1;
    const resultHint = playback?.battleData?.outcomeBanner || lastBattle?.outcomeBanner || "Battle controls";

    refs.logPanel.innerHTML = `
      <div class="panel-head">
        <h3 class="section-title">Battle Log</h3>
        <span class="tag">${escapeHtml(resultHint)}</span>
      </div>
      <div class="battle-log">
        <div class="battle-log__body" id="battle-log-body">
          ${renderLogEntries(logActions)}
        </div>
      </div>
      <div class="controls">
        <div class="control-row">
          <button class="btn btn--primary" data-action="start-battle" ${playback || !state.run ? "disabled" : ""}>Start Battle</button>
          <button class="btn" data-action="replay-last-battle" ${playback || !lastBattle ? "disabled" : ""}>Replay Last Battle</button>
          <button class="btn" data-action="skip-battle" ${playback ? "" : "disabled"}>Skip</button>
          <button class="btn" data-action="back-to-menu">Main Menu</button>
          <button class="btn btn--danger" data-action="retire-run" ${!state.run || playback ? "disabled" : ""}>Retire Run</button>
        </div>
        <div class="log-control-row">
          <span class="muted">Battle Speed</span>
          <div class="speed-group">
            ${[1, 2, 4]
              .map(
                (value) => `
                  <button class="btn btn--tiny ${speed === value ? "is-active" : ""}" data-action="set-speed" data-speed="${value}">
                    ${value}x
                  </button>
                `
              )
              .join("")}
          </div>
        </div>
        <div class="setting-row">
          <label><input type="checkbox" data-setting="screenShake" ${activeSettings.screenShake ? "checked" : ""} ${!state.run ? "disabled" : ""} /> Screen shake</label>
          <label><input type="checkbox" data-setting="autoScrollLog" ${activeSettings.autoScrollLog ? "checked" : ""} ${!state.run ? "disabled" : ""} /> Auto-scroll log</label>
          <label><input type="checkbox" data-setting="confirmReplace" ${activeSettings.confirmReplace ? "checked" : ""} ${!state.run ? "disabled" : ""} /> Confirm replacements</label>
        </div>
      </div>
    `;

    const logBody = document.getElementById("battle-log-body");
    if (logBody && activeSettings.autoScrollLog) {
      requestAnimationFrame(() => {
        logBody.scrollTop = logBody.scrollHeight;
      });
    }
  }

  function renderStatusBar(state) {
    if (!state.run && !playback) {
      refs.statusBar.innerHTML = "";
      return;
    }

    if (state.run && previousGold != null && state.run.gold !== previousGold) {
      goldFlashUntil = Date.now() + 480;
    }

    refs.statusBar.innerHTML = state.run
      ? `
        <div class="status-card status-card--gold ${Date.now() < goldFlashUntil ? "is-flashing" : ""}">
          <span>Gold</span>
          <strong>${formatNumber(state.run.gold)}</strong>
        </div>
        <div class="status-card">
          <span>Battle</span>
          <strong>${state.run.stage}/30</strong>
        </div>
        <div class="status-card">
          <span>Win Streak</span>
          <strong>${formatNumber(state.run.winStreak)}</strong>
        </div>
        <div class="status-card">
          <span>Legacy Shards</span>
          <strong>${formatNumber(state.meta.legacyShards)}</strong>
        </div>
        <div class="status-card">
          <span>Next Foe</span>
          <strong>${escapeHtml(state.run.currentEnemyTeam?.name || "Unknown")}</strong>
        </div>
      `
      : `
        <div class="status-card">
          <span>Final Battle</span>
          <strong>${escapeHtml(playback?.battleData?.encounterName || "Run Complete")}</strong>
        </div>
        <div class="status-card">
          <span>Outcome</span>
          <strong>${escapeHtml(playback?.battleData?.outcome || "Complete")}</strong>
        </div>
        <div class="status-card">
          <span>Legacy Shards</span>
          <strong>${formatNumber(AutoBattle.gameState.getState().meta.legacyShards)}</strong>
        </div>
      `;

    previousGold = state.run ? state.run.gold : null;
  }

  function getModalOffer(state) {
    if (!state.run || !state.modal) {
      return null;
    }
    if (state.modal.type === "recruit") {
      return state.run.shop.recruitOffers.find((offer) => offer.offerId === state.modal.offerId) || null;
    }
    if (state.modal.type === "item") {
      return state.run.shop.itemOffers.find((offer) => offer.offerId === state.modal.offerId) || null;
    }
    return null;
  }

  function renderModal(state) {
    const offer = getModalOffer(state);
    if (!state.modal || !offer || !state.run) {
      refs.modalLayer.classList.add("hidden");
      refs.modalLayer.innerHTML = "";
      return;
    }

    const isRecruit = state.modal.type === "recruit";
    const title = isRecruit ? "Choose A Slot To Replace" : "Choose A Unit To Equip";
    const detail = isRecruit ? getTemplate(offer.templateId) : getItem(offer.itemId);

    refs.modalLayer.classList.remove("hidden");
    refs.modalLayer.innerHTML = `
      <div class="modal">
        <div class="panel-head">
          <h3 class="section-title">${escapeHtml(title)}</h3>
          <button class="btn btn--ghost btn--tiny" data-action="close-modal">Close</button>
        </div>
        <div class="modal-grid">
          <article class="modal-card">
            <h4>${escapeHtml(detail.name)}</h4>
            <p class="muted">${escapeHtml(isRecruit ? `${detail.flavor} Joins at level ${offer.level || 1}.` : detail.tooltip)}</p>
            <div class="offer-meta">
              <span class="resource-pill"><strong>${formatNumber(offer.cost)}</strong> Cost</span>
              ${isRecruit ? `<span class="resource-pill"><strong>${escapeHtml(titleCase(detail.rarity))}</strong> Rarity</span>` : ""}
            </div>
          </article>
          <div class="slot-grid">
            ${state.run.team
              .map((unit, slotIndex) => {
                const currentItem = unit.itemId ? getItem(unit.itemId) : null;
                return `
                  <article class="modal-card">
                    <h4>Slot ${slotIndex + 1}: ${escapeHtml(unit.name)}</h4>
                    <p class="muted">
                      ${escapeHtml(unit.classKey)} • Lv ${unit.level}
                      ${currentItem ? `• ${escapeHtml(currentItem.name)}` : "• No item"}
                    </p>
                    <button
                      class="btn btn--primary"
                      data-action="${isRecruit ? "confirm-recruit-slot" : "confirm-item-slot"}"
                      data-slot-index="${slotIndex}"
                      data-offer-id="${escapeHtml(offer.offerId)}"
                    >
                      ${isRecruit ? "Replace This Slot" : "Equip Here"}
                    </button>
                  </article>
                `;
              })
              .join("")}
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn" data-action="close-modal">Cancel</button>
        </div>
      </div>
    `;
  }

  function renderGame(state) {
    renderStatusBar(state);
    renderTeamPanel(state);
    renderBattlePanel(state);
    renderShopPanel(state);
    renderLogPanel(state);
  }

  function render(state) {
    if (!refs.menuScreen) {
      init();
    }
    setActiveScreen(state.screen);
    renderMenu(state);
    renderMeta(state);
    renderGame(state);
    renderModal(state);
  }

  function showToast(message, tone) {
    if (!message) {
      return;
    }

    const toast = document.createElement("div");
    toast.className = `toast ${tone === "danger" ? "is-danger" : "is-success"}`;
    toast.textContent = message;
    refs.toastLayer.appendChild(toast);
    window.setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  function schedulePlaybackStep() {
    window.clearTimeout(playbackTimer);
    if (!playback || playback.finished) {
      return;
    }
    playbackTimer = window.setTimeout(stepPlayback, getPlaybackDelay());
  }

  function clearPlayback(onFinishCallback) {
    window.clearTimeout(playbackTimer);
    const finishedPlayback = playback;
    playback = null;
    render(AutoBattle.gameState.getState());
    if (onFinishCallback) {
      onFinishCallback(finishedPlayback);
    }
  }

  function finishPlayback(skipDelay) {
    if (!playback) {
      return;
    }
    playback.currentSnapshot = playback.battleData.finalSnapshot;
    playback.visibleLogs = playback.battleData.actions.slice();
    playback.lastAction = playback.battleData.actions[playback.battleData.actions.length - 1] || null;
    playback.finished = true;
    render(AutoBattle.gameState.getState());
    const finishHandler = playback.onFinish;
    window.clearTimeout(playbackTimer);
    playbackTimer = window.setTimeout(() => {
      clearPlayback(finishHandler);
    }, skipDelay ? 160 : 1100);
  }

  function stepPlayback() {
    if (!playback) {
      return;
    }
    const nextAction = playback.battleData.actions[playback.actionIndex];
    if (!nextAction) {
      finishPlayback(false);
      return;
    }

    playback.currentSnapshot = nextAction.snapshot;
    playback.visibleLogs.push(nextAction);
    playback.lastAction = nextAction;
    playback.actionIndex += 1;
    render(AutoBattle.gameState.getState());
    schedulePlaybackStep();
  }

  function playBattle(battleData, options) {
    window.clearTimeout(playbackTimer);
    playback = {
      battleData,
      currentSnapshot: battleData.startSnapshot,
      visibleLogs: [],
      lastAction: null,
      actionIndex: 0,
      finished: false,
      onFinish: options?.onFinish || null,
    };
    render(AutoBattle.gameState.getState());
    schedulePlaybackStep();
  }

  function skipPlayback() {
    if (!playback) {
      return false;
    }
    finishPlayback(true);
    return true;
  }

  function cancelPlayback() {
    if (!playback) {
      return false;
    }
    window.clearTimeout(playbackTimer);
    playback = null;
    render(AutoBattle.gameState.getState());
    return true;
  }

  function isPlaybackActive() {
    return Boolean(playback);
  }

  AutoBattle.ui = {
    init,
    render,
    showToast,
    playBattle,
    skipPlayback,
    cancelPlayback,
    isPlaybackActive,
  };
})();
