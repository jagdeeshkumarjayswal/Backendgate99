const { MongoClient } = require('mongodb');

let client;
let db;

async function connectDb() {
  if (db) return db;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI .env file me set nahi hai.');
  client = new MongoClient(uri);
  await client.connect();
  db = client.db(process.env.MONGODB_DB_NAME || 'gate99');
  console.log('[db] MongoDB Atlas se connect ho gaya:', db.databaseName);
  return db;
}

function getDb() {
  if (!db) throw new Error('Database abhi connect nahi hui — connectDb() pehle call karein.');
  return db;
}

// Collections whose name starts with "_" are internal (e.g. "_otps")
// and are hidden from listTables/ping/getAll-by-mistake style browsing.
const INTERNAL_PREFIX = '_';

async function listPublicCollections() {
  const cols = await getDb().listCollections({}, { nameOnly: true }).toArray();
  return cols.map((c) => c.name).filter((n) => !n.startsWith(INTERNAL_PREFIX));
}

module.exports = { connectDb, getDb, listPublicCollections, INTERNAL_PREFIX };
