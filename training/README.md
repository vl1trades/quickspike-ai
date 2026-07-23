# Ball detector training

`train_ball_detector.ipynb` fine-tunes a YOLOv8n model to detect a volleyball, then exports it to TensorFlow.js for use in the app (see `docs/plan.md`, "Ball-Tracking AI"). This runs outside the main app — open it in [Google Colab](https://colab.research.google.com/) (free GPU tier is enough), not locally.

1. Upload/open `train_ball_detector.ipynb` in Colab.
2. Runtime → Change runtime type → GPU (T4).
3. Get a free [Roboflow](https://roboflow.com) API key and paste it into the download cell — never commit it or share it in chat.
4. Run all cells. Training takes roughly 30-60 minutes on the free tier.
5. Download the resulting `ball_detector_tfjs.zip` from the last cell and bring it back to the app repo — that's what gets wired into `src/inference/`.
