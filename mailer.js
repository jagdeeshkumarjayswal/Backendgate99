const nodemailer = require('nodemailer');

let transporter;

function getTransporter() {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || 'true') === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
  return transporter;
}

async function sendOtpEmail(email, otp, name) {
  const fromName = process.env.SMTP_FROM_NAME || 'GATE99';
  await getTransporter().sendMail({
    from: `"${fromName}" <${process.env.SMTP_USER}>`,
    to: email,
    subject: `${fromName} — Your OTP code`,
    html: `Hi ${name || ''},<br><br>Your ${fromName} OTP is <b style="font-size:20px">${otp}</b>.<br>` +
          `It is valid for 10 minutes. If you did not request this, you can ignore this email.<br><br>— ${fromName}`
  });
}

module.exports = { sendOtpEmail };
