export class Groq {
  constructor() {
    const create = (request) => globalThis.standIns.askAi(request);
    this.chat = { completions: { create } };
    this.audio = { transcriptions: { create } };
  }
}
export default Groq;
