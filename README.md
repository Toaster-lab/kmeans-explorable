# kmeans-explorable

An explorable explainer about k-means clustering, told with seals and zookeepers by Thorben Che Koch. I built this because I am passionate about machine learning and I love seals!

Live site: https://kmeans-explorable-web.vercel.app/

![K-means explorable title page with seals on a beach](images/homepage.png)

## What's inside

- `web/` is the website: plain HTML, CSS and JavaScript, no build step.
  - `main.js` draws the canvases and handles the controls.
  - `kmeans.py` does the maths. It runs in the browser with Pyodide.
- `python/kmeans.py` is a separate script. The website shows a copy of it but does not run it.

![Grey seals with keepers placed among them, next to the Python code](images/before_running.png)

![Seals grouped by colour around their keepers, next to the Python code](images/after_running.png)

## Running it locally

```
cd web
python -m http.server
```

Then open http://localhost:8000. You need an internet connection, and opening `index.html` straight from disk will not work.

## Credits and license

Design inspired by the [k-means explorable](https://k-means-explorable.vercel.app/) by Yi Zhe Ang.

The code is under the [MIT license](LICENSE).
