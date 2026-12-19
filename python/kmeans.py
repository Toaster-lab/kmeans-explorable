import matplotlib.pyplot as plt
from sklearn.cluster import KMeans
from sklearn.datasets import make_blobs

X, _ = make_blobs(1500, centers=6, cluster_std=5, center_box=(0, 70))
means = X[:6]  # 6 random points to start

for step in range(15):
    model = KMeans(6, init=means, max_iter=1).fit(X)  # one k-means step
    means = model.cluster_centers_

    plt.clf()
    plt.scatter(X[:, 0], X[:, 1], c=model.labels_, s=4, cmap="tab10")
    plt.scatter(means[:, 0], means[:, 1], c="black", marker="x", s=150)
    plt.pause(0.7)

plt.show()
