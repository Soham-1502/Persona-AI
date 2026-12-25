export default { createTransport: () => ({ sendMail: (mail) => globalThis.standIns.sendMail(mail) }) };
