/**
 * pose.ts — 摄像头 + MediaPipe PoseLandmarker 封装。
 * 动态加载 @mediapipe/tasks-vision 与本地 wasm / 模型文件，失败时降级为 null（游戏自动切换键盘模拟模式）。
 */

import type { Landmark } from "./tracking";

export interface PoseFrame {
  landmarks: Landmark[] | null;
  timestamp: number;
}

export class PoseTracker {
  private video: HTMLVideoElement | null = null;
  private landmarker: { detectForVideo: (v: HTMLVideoElement, t: number) => { landmarks?: Array<Array<{ x: number; y: number; z: number; visibility?: number }>> }; close: () => void } | null = null;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  /** 0..1，每帧骨架可见度平滑值 */
  presence = 0;

  async init(): Promise<{ ok: boolean; error?: string }> {
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks("/wasm");
      this.landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task", delegate: "GPU" },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }) as unknown as PoseTracker["landmarker"];
    } catch (e) {
      return { ok: false, error: `姿态识别模型加载失败：${String(e)}` };
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
    } catch (e) {
      return { ok: false, error: `摄像头不可用：${e instanceof Error ? e.message : String(e)}` };
    }
    const video = document.createElement("video");
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    this.video = video;
    return { ok: true };
  }

  /** 每个渲染帧调用；返回最新骨架（没有新视频帧时返回上一帧结果缓存由调用方持有） */
  detect(): PoseFrame {
    if (!this.video || !this.landmarker) return { landmarks: null, timestamp: 0 };
    if (this.video.currentTime === this.lastVideoTime) {
      return { landmarks: null, timestamp: this.lastVideoTime };
    }
    this.lastVideoTime = this.video.currentTime;
    let out: Landmark[] | null = null;
    try {
      const res = this.landmarker.detectForVideo(this.video, performance.now());
      const lms = res.landmarks?.[0];
      if (lms && lms.length >= 25) out = lms as Landmark[];
    } catch {
      out = null;
    }
    const target = out ? 1 : 0;
    this.presence += (target - this.presence) * 0.15;
    return { landmarks: out, timestamp: this.lastVideoTime };
  }

  getVideo(): HTMLVideoElement | null {
    return this.video;
  }

  dispose(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    try { this.landmarker?.close(); } catch { /* ignore */ }
    this.landmarker = null;
    if (this.video) { this.video.srcObject = null; this.video = null; }
  }
}
