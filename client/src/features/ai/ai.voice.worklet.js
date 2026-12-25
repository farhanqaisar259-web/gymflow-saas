/* global AudioWorkletProcessor, registerProcessor, sampleRate */
// 20 ms PCM16 packets. No microphone samples are stored outside the live call.
class GymFlowMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(Math.round(sampleRate / 50));
    this.offset = 0;
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) for (const sample of channel) {
      const value = Math.max(-1, Math.min(1, sample));
      this.samples[this.offset++] = Math.round(value * (value < 0 ? 32768 : 32767));
      if (this.offset === this.samples.length) {
        const buffer = new ArrayBuffer(this.samples.length * 2);
        const view = new DataView(buffer);
        for (let i = 0; i < this.samples.length; i++) view.setInt16(i * 2, this.samples[i], true);
        this.port.postMessage(buffer, [buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("gymflow-microphone", GymFlowMicrophone);
