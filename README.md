# kmeans-explorable

An explorable explainer about k-means clustering, told with seals and zookeepers by Thorben Che Koch. I built this because I am passionate about Machine learning and I love seals!

Live site: https://kmeans-explorable-web.vercel.app/

- `web/` is the website: plain HTML, CSS and JavaScript, no build step.
  - `main.js` draws the canvases and handles the controls
  - `kmeans.py` does the maths. It runs in the browser with Pyodide
- `python/kmeans.py` is a separate script. The website shows a copy of it but does not run it.

## Running it locally

```
cd web
python -m http.server
```

Then open http://localhost:8000. You need an internet connection, and opening `index.html` straight from disk will not work.

Design inspired by the [k-means explorable](https://k-means-explorable.vercel.app/) by Yi Zhe Ang.
