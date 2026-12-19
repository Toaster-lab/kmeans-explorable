import json

import numpy as np
from sklearn.cluster import KMeans, kmeans_plusplus
from sklearn.metrics import pairwise_distances_argmin


def init_means(X, k, seed):
    return kmeans_plusplus(X, k, random_state=seed)[0]  # k spread-out points to start


def step(X, means):
    return KMeans(len(means), init=means, max_iter=1).fit(X).cluster_centers_  # one k-means step


# main.js calls this. Data goes in and out as JSON text.
def call(op, payload):
    p = json.loads(payload)
    X = np.array(p["X"], dtype=float)
    if op == "init":
        return json.dumps(init_means(X, p["k"], p["seed"]).tolist())
    if op == "elbow":
        models = [KMeans(k, n_init=10, random_state=0).fit(X) for k in range(1, 9)]
        return json.dumps([{"inertia": float(m.inertia_), "waddle": float(m.transform(X).min(axis=1).mean()),
                            "C": m.cluster_centers_.tolist(), "labels": m.labels_.tolist()} for m in models])

    C = np.array(p["C"], dtype=float)
    if op == "step":
        return json.dumps(step(X, C).tolist())
    if op == "assign":
        return json.dumps(pairwise_distances_argmin(X, C).tolist())

    labels = np.array(p["labels"], dtype=int)
    groups = [labels == j for j in range(len(C))]
    if op == "update":
        return json.dumps([(X[g].mean(axis=0) if g.any() else C[j]).tolist() for j, g in enumerate(groups)])
    d = np.linalg.norm(X - C[labels], axis=1)  # how far each seal has to waddle
    if op == "score":
        return json.dumps({"inertia": float((d ** 2).sum()), "waddle": float(d.mean())})
    if op == "waddles":  # average distance from each keeper to their own seals
        return json.dumps([float(d[g].mean()) if g.any() else 0 for g in groups])
    raise ValueError(op)
