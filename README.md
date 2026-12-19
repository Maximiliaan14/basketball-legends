# Basketball Legends

Spelen: https://maximiliaan14.github.io/basketball-legends/

- De map in de root is de online versie (statische NBA-data, werkt op GitHub Pages).
- `server/` is de versie met live NBA-data van ESPN: `cd server && npm start`, daarna http://localhost:3000.

Fan-project, niet gelieerd aan de NBA.

## Dagelijkse data
Een GitHub Action (`.github/workflows/update-data.yml`) draait elke dag om 10:00 UTC
`scripts/update-data.mjs`: die haalt de nieuwste NBA-data van ESPN op en werkt `api/*.json` bij.
Handmatig: tab **Actions → NBA-data verversen → Run workflow**, of lokaal `npm install && npm run update-data`.
