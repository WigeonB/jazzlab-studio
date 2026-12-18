// ============================================================================
// JazzLab Studio — Quick Microphone Practice Recorder
// ============================================================================

export class PracticeRecorder {
  constructor() {
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
    this.isRecording = false;
    this.startTime = 0;
    this.timerId = null;
    this.lastBlobUrl = null;
    this.recordings = []; // { id, name, url, durationSec, timestamp }
  }

  async toggle(onTick, onFinished, onError) {
    if (this.isRecording) {
      this.stop();
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

      this.chunks = [];
      this.mediaRecorder = new MediaRecorder(this.stream, { mimeType });

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };

      this.mediaRecorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const durationSec = Math.max(1, Math.round((Date.now() - this.startTime) / 1000));
        const item = {
          id: `rec-${Date.now()}`,
          name: `Toma ${this.recordings.length + 1} (${formatTime(durationSec)})`,
          url,
          durationSec,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        this.recordings.unshift(item);
        this.cleanupStream();
        if (onFinished) onFinished(item, this.recordings);
      };

      this.mediaRecorder.start(250);
      this.isRecording = true;
      this.startTime = Date.now();
      this.timerId = setInterval(() => {
        const sec = Math.floor((Date.now() - this.startTime) / 1000);
        if (onTick) onTick(formatTime(sec));
      }, 250);
      return true;
    } catch (err) {
      this.cleanupStream();
      if (onError) onError(err?.message || 'No se pudo acceder al micrófono.');
      return false;
    }
  }

  stop() {
    if (this.mediaRecorder && this.isRecording) {
      this.isRecording = false;
      clearInterval(this.timerId);
      this.timerId = null;
      this.mediaRecorder.stop();
    }
  }

  cleanupStream() {
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
  }
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
