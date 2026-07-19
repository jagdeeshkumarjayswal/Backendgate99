const crypto = require('crypto');

// Same output as Code.gs's hash(): lowercase hex SHA-256 digest.
function hash(str) {
  return crypto.createHash('sha256').update(String(str), 'utf8').digest('hex');
}

module.exports = { hash };
