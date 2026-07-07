/**
 * SleepEaseTech — Capture Processor (AudioWorklet)
 * Ships raw mic samples from the audio thread to the main thread in
 * batched chunks, feeding the YAMNet inference ring buffer.
 */

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // Batch ~46ms of audio per postMessage (16 quanta at 128 frames)
    // to keep message overhead low without adding meaningful latency.
    this.batchSize = 128 * 16;
    this.buffer = new Float32Array(this.batchSize);
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];

    let read = 0;
    while (read < channel.length) {
      const space = this.batchSize - this.offset;
      const n = Math.min(space, channel.length - read);
      this.buffer.set(channel.subarray(read, read + n), this.offset);
      this.offset += n;
      read += n;
      if (this.offset === this.batchSize) {
        // Transfer a copy; keep reusing the local buffer
        const out = this.buffer.slice();
        this.port.postMessage({ samples: out }, [out.buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('capture-processor', CaptureProcessor);
