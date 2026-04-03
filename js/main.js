(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  const gameState = AutoBattle.gameState;
  const ui = AutoBattle.ui;
  const { getItem } = AutoBattle.items;
  const { getTemplate } = AutoBattle.units;

  function handleResult(result) {
    if (result?.message) {
      ui.showToast(result.message, result.tone || "success");
    }
    return result;
  }

  function confirmReplacement(slotIndex, type, offerId) {
    const state = gameState.getState();
    if (!state.run) {
      return false;
    }
    if (!state.run.settings.confirmReplace) {
      return true;
    }

    const unit = state.run.team[slotIndex];
    if (!unit) {
      return true;
    }

    if (type === "recruit") {
      const offer = state.run.shop.recruitOffers.find((entry) => entry.offerId === offerId);
      const template = offer ? getTemplate(offer.templateId) : null;
      return window.confirm(`Replace ${unit.name} with ${template?.name || "this recruit"}?`);
    }

    const offer = state.run.shop.itemOffers.find((entry) => entry.offerId === offerId);
    const item = offer ? getItem(offer.itemId) : null;
    const currentItem = unit.itemId ? getItem(unit.itemId) : null;
    return window.confirm(
      currentItem
        ? `Replace ${currentItem.name} on ${unit.name} with ${item?.name || "this item"}?`
        : `Equip ${item?.name || "this item"} on ${unit.name}?`
    );
  }

  function handleStartBattle() {
    if (ui.isPlaybackActive()) {
      return;
    }
    const result = gameState.startBattle();
    if (!result.ok) {
      handleResult(result);
      return;
    }

    const finishHandler = result.battleData.endSummary
      ? function onRunFinished() {
          gameState.backToMenu();
          ui.showToast(
            `Run complete. Earned ${result.battleData.endSummary.legacyShards} Legacy Shards.`,
            "success"
          );
        }
      : null;

    ui.playBattle(result.battleData, {
      onFinish: finishHandler,
    });
  }

  function handleClick(event) {
    const target = event.target.closest("[data-action]");
    if (!target) {
      return;
    }

    const action = target.dataset.action;
    const state = gameState.getState();

    if (action === "continue-run") {
      handleResult(gameState.continueRun());
      return;
    }
    if (action === "new-run") {
      if (ui.isPlaybackActive()) {
        ui.cancelPlayback();
      }
      if (state.run && !window.confirm("Start a fresh run and overwrite the active one?")) {
        return;
      }
      handleResult(gameState.startNewRun());
      return;
    }
    if (action === "open-meta") {
      if (ui.isPlaybackActive()) {
        ui.cancelPlayback();
      }
      handleResult(gameState.openMetaShop());
      return;
    }
    if (action === "back-to-menu") {
      if (ui.isPlaybackActive()) {
        ui.cancelPlayback();
      }
      handleResult(gameState.backToMenu());
      return;
    }
    if (action === "reset-save") {
      if (ui.isPlaybackActive()) {
        ui.cancelPlayback();
      }
      if (!window.confirm("Reset both the current run and permanent meta progression?")) {
        return;
      }
      handleResult(gameState.resetAllData());
      return;
    }
    if (action === "buy-meta-upgrade") {
      handleResult(gameState.purchaseMetaUpgrade(target.dataset.upgradeKey));
      return;
    }
    if (action === "buy-recruit") {
      gameState.openRecruitModal(target.dataset.offerId);
      return;
    }
    if (action === "buy-item") {
      gameState.openItemModal(target.dataset.offerId);
      return;
    }
    if (action === "close-modal") {
      gameState.closeModal();
      return;
    }
    if (action === "confirm-recruit-slot") {
      const slotIndex = Number(target.dataset.slotIndex);
      const offerId = target.dataset.offerId;
      if (!confirmReplacement(slotIndex, "recruit", offerId)) {
        return;
      }
      handleResult(gameState.purchaseRecruit(offerId, slotIndex));
      return;
    }
    if (action === "confirm-item-slot") {
      const slotIndex = Number(target.dataset.slotIndex);
      const offerId = target.dataset.offerId;
      if (!confirmReplacement(slotIndex, "item", offerId)) {
        return;
      }
      handleResult(gameState.purchaseItem(offerId, slotIndex));
      return;
    }
    if (action === "buy-level") {
      handleResult(gameState.purchaseLevelUp(Number(target.dataset.slotIndex)));
      return;
    }
    if (action === "buy-run-upgrade") {
      handleResult(gameState.purchaseRunUpgrade(target.dataset.upgradeKey));
      return;
    }
    if (action === "reroll-shop") {
      handleResult(gameState.rerollShop());
      return;
    }
    if (action === "start-battle") {
      handleStartBattle();
      return;
    }
    if (action === "replay-last-battle") {
      if (!state.run?.lastBattle || ui.isPlaybackActive()) {
        return;
      }
      ui.playBattle(state.run.lastBattle);
      return;
    }
    if (action === "skip-battle") {
      ui.skipPlayback();
      return;
    }
    if (action === "set-speed") {
      handleResult(gameState.setBattleSpeed(Number(target.dataset.speed)));
      return;
    }
    if (action === "retire-run") {
      if (!window.confirm("Retire this run and cash out a reduced Legacy Shard reward?")) {
        return;
      }
      handleResult(gameState.retireRun());
    }
  }

  function handleChange(event) {
    const settingKey = event.target.dataset.setting;
    if (!settingKey) {
      return;
    }
    gameState.setSetting(settingKey, Boolean(event.target.checked));
  }

  function boot() {
    ui.init();
    const metaState = AutoBattle.save.loadMetaState();
    const runState = AutoBattle.save.loadRunState(metaState);
    gameState.subscribe((state) => {
      ui.render(state);
    });
    gameState.boot(metaState, runState);
    document.addEventListener("click", handleClick);
    document.addEventListener("change", handleChange);
  }

  window.addEventListener("DOMContentLoaded", boot);
})();
