const { getDb, INTERNAL_PREFIX } = require('./db');

const OTP_COLLECTION = INTERNAL_PREFIX + 'otps';
const OTP_TTL_SECONDS = 600; // 10 minutes — same as Code.gs

// Call once at startup so expired OTPs auto-delete themselves.
async function ensureOtpIndex() {
  const col = getDb().collection(OTP_COLLECTION);
  await col.createIndex({ createdAt: 1 }, { expireAfterSeconds: OTP_TTL_SECONDS });
  await col.createIndex({ key: 1 }, { unique: true });
}

function otpKey(email, purpose) {
  return 'otp_' + (purpose || 'verify') + '_' + String(email).toLowerCase().trim();
}

async function putOtp(email, purpose, otp) {
  const col = getDb().collection(OTP_COLLECTION);
  const key = otpKey(email, purpose);
  await col.updateOne(
    { key },
    { $set: { key, otp: String(otp), createdAt: new Date() } },
    { upsert: true }
  );
}

async function getOtp(email, purpose) {
  const col = getDb().collection(OTP_COLLECTION);
  const doc = await col.findOne({ key: otpKey(email, purpose) });
  return doc ? doc.otp : null;
}

async function removeOtp(email, purpose) {
  const col = getDb().collection(OTP_COLLECTION);
  await col.deleteOne({ key: otpKey(email, purpose) });
}

module.exports = { ensureOtpIndex, putOtp, getOtp, removeOtp, OTP_TTL_SECONDS };
