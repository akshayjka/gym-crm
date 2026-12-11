import dns from 'node:dns';
import http from 'node:http';
import { MongoClient } from 'mongodb';

// Bypass local Windows/ISP DNS blocks on MongoDB SRV records
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (_) {}

const DEFAULT_URI =
  'mongodb+srv://akshayjai19001900_db_user:Akshay_2001@cluster0.crz5bwq.mongodb.net/gympulse_saas?authSource=admin&retryWrites=true&w=majority';

let activeUri = (process.env.MONGODB_URI || DEFAULT_URI).trim();

let cachedClient = null;
let cachedDb = null;

function normalizeMongoUri(rawUri) {
  let u = (rawUri || DEFAULT_URI).trim();
  // Safely encode username/password if unencoded special characters exist
  const match = u.match(/^(mongodb(?:\+srv)?:\/\/)([^:@]+):([^@]+)@(.+)$/);
  if (match) {
    const [, prefix, user, pass, rest] = match;
    const safeUser = encodeURIComponent(decodeURIComponent(user));
    const safePass = encodeURIComponent(decodeURIComponent(pass));
    u = `${prefix}${safeUser}:${safePass}@${rest}`;
  }
  if (!u.includes('authSource=')) {
    u += (u.includes('?') ? '&' : '?') + 'authSource=admin';
  }
  return u;
}

async function getDb(overrideUri) {
  const targetUri = normalizeMongoUri(overrideUri || activeUri);
  if (overrideUri && targetUri !== activeUri) {
    if (cachedClient) {
      try { await cachedClient.close(); } catch (_) {}
    }
    cachedClient = null;
    cachedDb = null;
    activeUri = targetUri;
  }

  if (!cachedClient) {
    const client = new MongoClient(targetUri, {
      serverSelectionTimeoutMS: 8000,
    });
    try {
      await client.connect();
      cachedClient = client;
      cachedDb = client.db('gympulse_saas');
    } catch (err) {
      cachedClient = null;
      cachedDb = null;
      try { await client.close(); } catch (_) {}
      throw err;
    }
  }
  return cachedDb;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    try {
      const db = await getDb();
      const leads = await db
        .collection('interested_leads')
        .find({})
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray();
      return res.status(200).json({ ok: true, count: leads.length, leads });
    } catch (error) {
      return res.status(500).json({ ok: false, error: error.message });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body =
      typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    if (!body.name || !body.phone || !body.gymName) {
      return res.status(400).json({
        ok: false,
        error: 'Name, phone, and gymName are required fields.',
      });
    }

    const db = await getDb(body.mongoUriOverride);
    const collection = db.collection('interested_leads');

    const doc = {
      name: String(body.name).trim(),
      phone: String(body.phone).trim(),
      gymName: String(body.gymName).trim(),
      email: body.email ? String(body.email).trim() : '',
      city: body.city ? String(body.city).trim() : '',
      memberCount: body.memberCount || '100 - 300',
      interestedPlan: body.interestedPlan || 'Complete Single-Branch (₹2,199/mo)',
      message: body.message ? String(body.message).trim() : '',
      source: body.source || 'GymPulse Landing Page',
      createdAt: new Date(),
    };

    const result = await collection.insertOne(doc);

    return res.status(200).json({
      ok: true,
      insertedId: result.insertedId,
      collection: 'gympulse_saas.interested_leads',
    });
  } catch (error) {
    console.error('MongoDB enquiry insert error:', error);
    const isAuthErr =
      error.code === 8000 ||
      (error.message && error.message.toLowerCase().includes('bad auth'));
    return res.status(500).json({
      ok: false,
      error: isAuthErr
        ? 'MongoDB Atlas Authentication Failed (Code 8000): Verify the password for user "akshayjai19001900_db_user" in MongoDB Atlas → Security → Database Access, then paste the updated URI in the config box or update enquire.js.'
        : (error.message || 'Failed to save enquiry to MongoDB'),
    });
  }
}

// Standalone Node HTTP Server (runs automatically when executed via `node enquire.js`)
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('enquire.js');

if (isDirectRun) {
  const PORT = process.env.PORT || 5000;
  const server = http.createServer((req, res) => {
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.json = (data) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(data));
    };

    if (req.url === '/api/enquire' || req.url === '/api/enquire/') {
      let rawBody = '';
      req.on('data', (chunk) => {
        rawBody += chunk;
      });
      req.on('end', () => {
        req.body = rawBody;
        handler(req, res);
      });
    } else if (req.url === '/api/health') {
      res.status(200).json({ ok: true, service: 'GymPulse Enquiry API' });
    } else {
      res.status(404).json({ ok: false, error: 'Route not found. Use POST /api/enquire' });
    }
  });

  server.listen(PORT, () => {
    console.log(`✓ GymPulse MongoDB API running at http://localhost:${PORT}/api/enquire`);
  });
}