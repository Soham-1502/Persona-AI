export class Groq {
  constructor() {
    const create = (request, options) => globalThis.standIns.askAi(request, options);
    this.chat = { completions: { create } };
    this.audio = { transcriptions: { create } };
  }
}
export default Groq;
