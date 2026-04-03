# Auto Battle Simulator

Auto Battle Simulator is a zero-dependency browser game built with plain HTML, CSS, and vanilla JavaScript. You manage a three-unit squad, buy recruits and items between fights, watch deterministic auto-battles resolve, and spend permanent Legacy Shards in a meta shop after finishing or retiring a run.

## Features

- 30-stage single-player progression run with a boss every 5 stages
- 12 recruitable units across 4 rarities and 6 classes
- Deterministic battle simulation with log playback, `1x`, `2x`, `4x`, and skip
- Shop phase with recruit offers, item purchases, level-ups, and run upgrades
- Permanent meta progression stored separately from the current run
- Local save, continue, new run, retire run, and full reset support
- Static-site friendly structure with no backend and no build step

## How To Run Locally

### Option 1: Open directly

1. Download or clone this folder.
2. Open `index.html` in a browser.

### Option 2: Serve it with a tiny static server

From the project root, run one of these:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## GitHub Pages Deployment

This project is already a plain static site, so GitHub Pages can serve it directly.

1. Push this repository to GitHub.
2. Open the repository on GitHub.
3. Go to `Settings`.
4. Open the `Pages` section in the sidebar.
5. Under `Build and deployment`, set `Source` to `Deploy from a branch`.
6. Choose the `main` branch.
7. Choose the `/ (root)` folder.
8. Click `Save`.
9. Wait for GitHub Pages to publish the site.
10. Open the generated Pages URL shown in the `Pages` settings panel.

No workflow file, backend, package install, or build command is required.

## Project Structure

```text
index.html
style.css
js/
  main.js
  gameState.js
  units.js
  items.js
  battle.js
  enemyGenerator.js
  shop.js
  save.js
  ui.js
  utils.js
README.md
```

## Notes On Saves

- Current run data and permanent meta progression are stored in `localStorage`.
- The game auto-saves after major changes like purchases, rerolls, settings changes, and battle resolution.
- The main menu includes `Reset Save` to wipe both the active run and permanent progression.

## Expansion Ideas

- Add a bench and team-slot expansion
- Add more items and rarity-specific item tiers
- Add trait synergies and duplicate merge upgrades
- Add endless mode or seeded challenge runs
- Add battle history and local high-score tracking

## MVP Design Intent

This version favors clarity and easy expansion over heavy systems. Core combat, rewards, items, soft-fail progression, and meta upgrades are fully implemented. More advanced systems are intentionally left for future iterations.
