# Orbital Postcard

Live ISS tracker that turns the weather beneath the station into illustrated, collectible postcards.

The station circles Earth every ~90 minutes. This page follows its sub-satellite point on an orthographic Canvas globe, finds the nearest country, fetches the current weather there, and composes a postcard you can keep on your device.

## Features

- **Live ground track** — position, altitude, velocity and day/night state from the Where The ISS At API, refreshed every 30 seconds.
- **Hand-drawn globe** — Canvas orthographic projection with custom land outlines, graticule, atmospheric glow, a pulsing station marker, footprint ring and fading orbital trail.
- **Weather beneath the station** — current temperature, feels-like, wind, humidity and a WMO condition from Open-Meteo, including over open ocean.
- **Nearest country** — country name, flag, capital, region, population, currency and languages from REST Countries, matched by great-circle distance to country centroids.
- **Collectible postcards** — save up to 12 dispatches to `localStorage` and delete them from the archive. Nothing leaves your browser.
- **Honest states** — loading skeletons, partial data, rate limiting, offline and cached fallbacks with a manual refresh, plus `prefers-reduced-motion` support.

## Data sources

| Data | API |
| --- | --- |
| ISS position | [Where The ISS At](https://wheretheiss.at/w/developer) |
| Current weather | [Open-Meteo](https://open-meteo.com/) |
| Country details | [REST Countries](https://restcountries.com) |

All requests run directly from the browser. No API keys, accounts, backend or tracking.

The nearest country is approximated from country centroids, so it can differ from a true coastline lookup when the station is near a border or a small island. Weather is requested for the exact sub-satellite coordinates.

## Run locally

The app is plain HTML, CSS and JavaScript. Serve the folder with any static server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Test

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

## Deploy

Pushes to `main` deploy the site to GitHub Pages through `.github/workflows/pages.yml`.

## Privacy

Postcards and API responses are cached in `localStorage` only. Clearing site data removes them.

## License

MIT
