(function () {
  const AutoBattle = (window.AutoBattle = window.AutoBattle || {});
  let uniqueCounter = 0;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round(value, digits = 0) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }

  function formatPercent(value, digits = 0) {
    return `${round(value * 100, digits)}%`;
  }

  function titleCase(value) {
    return String(value || "")
      .replace(/[-_]/g, " ")
      .replace(/\b\w/g, (match) => match.toUpperCase());
  }

  function deepClone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function uid(prefix = "id") {
    uniqueCounter += 1;
    return `${prefix}-${Date.now().toString(36)}-${uniqueCounter.toString(36)}`;
  }

  function hashSeed(input) {
    const text = String(input);
    let hash = 1779033703 ^ text.length;

    for (let index = 0; index < text.length; index += 1) {
      hash = Math.imul(hash ^ text.charCodeAt(index), 3432918353);
      hash = (hash << 13) | (hash >>> 19);
    }

    return function nextHash() {
      hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
      hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
      hash ^= hash >>> 16;
      return hash >>> 0;
    };
  }

  function createRng(seed) {
    const seedFactory = hashSeed(seed);
    let state = seedFactory();

    function next() {
      state += 0x6d2b79f5;
      let current = state;
      current = Math.imul(current ^ (current >>> 15), current | 1);
      current ^= current + Math.imul(current ^ (current >>> 7), current | 61);
      return ((current ^ (current >>> 14)) >>> 0) / 4294967296;
    }

    return {
      next,
      float() {
        return next();
      },
      int(min, max) {
        return Math.floor(next() * (max - min + 1)) + min;
      },
      pick(items) {
        return items.length ? items[Math.floor(next() * items.length)] : null;
      },
      chance(probability) {
        return next() < probability;
      },
      shuffle(items) {
        const clone = items.slice();

        for (let index = clone.length - 1; index > 0; index -= 1) {
          const swapIndex = Math.floor(next() * (index + 1));
          [clone[index], clone[swapIndex]] = [clone[swapIndex], clone[index]];
        }

        return clone;
      },
    };
  }

  function sampleWithoutReplacement(items, count, rng) {
    return rng.shuffle(items).slice(0, count);
  }

  function weightedPick(entries, rng) {
    const totalWeight = entries.reduce((sum, entry) => sum + Math.max(0, entry.weight || 0), 0);

    if (totalWeight <= 0) {
      return entries[0] || null;
    }

    let threshold = rng.float() * totalWeight;

    for (const entry of entries) {
      threshold -= Math.max(0, entry.weight || 0);
      if (threshold <= 0) {
        return entry;
      }
    }

    return entries[entries.length - 1] || null;
  }

  function sum(items, iteratee) {
    return items.reduce((total, item) => total + iteratee(item), 0);
  }

  function nonNull(items) {
    return items.filter(Boolean);
  }

  function createSeed() {
    return Array.from(arguments)
      .flat()
      .map((part) => String(part))
      .join("|");
  }

  function firstDefined() {
    for (const value of arguments) {
      if (value !== undefined) {
        return value;
      }
    }

    return undefined;
  }

  function formatNumber(value) {
    return new Intl.NumberFormat("en-US").format(Math.round(value));
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  AutoBattle.utils = {
    clamp,
    round,
    formatPercent,
    titleCase,
    deepClone,
    uid,
    hashSeed,
    createRng,
    sampleWithoutReplacement,
    weightedPick,
    sum,
    nonNull,
    createSeed,
    firstDefined,
    formatNumber,
    escapeHtml,
  };
})();
