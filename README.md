# orbit-weather-postcard

Live ISS tracker that turns the weather beneath the station into illustrated postcards.

## Live demo

After publishing, the site is served from GitHub Pages (GitHub Actions source).

## Development

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

## License

MIT
