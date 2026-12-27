const nodemailer = { createTransport: () => ({ sendMail: (mail) => globalThis.standIns.sendMail(mail) }) };
export default nodemailer;
