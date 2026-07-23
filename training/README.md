# Ball detector training

`train_ball_detector.ipynb` fine-tunes a YOLOv8n model to detect a volleyball, then exports it to **LiteRT** (`.tflite`) for use in the app via the official `@ultralytics/yolo` + `@litertjs/core` npm packages (see `docs/plan.md`, "Ball-Tracking AI" — note Ultralytics deprecated direct TF.js export in favor of LiteRT partway through this project, so the export format is newer than that doc originally assumed). This runs outside the main app — open it in [Google Colab](https://colab.research.google.com/) (free GPU tier is enough), not locally.

**v2 (current):** the first trained model (mAP50 0.993 on its own validation split) still failed to detect the ball on real test footage shot from angles other than clean side-on. This version trains on three merged public Roboflow datasets instead of one, plus rotation/flip augmentation, to make the *detector* itself more robust to camera angle and footage style. It does **not** fix the separate issue that the speed *math* needs a roughly perpendicular camera angle to be accurate — that's a geometry limitation independent of how good detection is, not something more training data can solve.

1. Upload/open `train_ball_detector.ipynb` in Colab.
2. Runtime → Change runtime type → GPU (T4).
3. Get a free [Roboflow](https://roboflow.com) API key and paste it into the download cell — never commit it or share it in chat.
4. Run all cells, top to bottom. Training takes roughly 30-60 minutes on the free tier (more data than v1, so possibly longer).
5. Download the resulting `.tflite` file from the last cell and bring it back to the app repo (`public/models/ball-detector.tflite`) — that's what the app actually loads.

If you restart the Colab runtime for any reason, re-run every cell from the top (Runtime → Run all) — a restart clears all in-memory state, so `dataset`/`model` won't exist until earlier cells run again.
