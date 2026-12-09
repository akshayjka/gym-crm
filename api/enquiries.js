import { MongoClient } from 'mongodb';

   const uri = process.env.MONGODB_URI; 
   // Set MONGODB_URI in Vercel/Netlify Dashboard to:
   // mongodb+srv://akshayjai19001900_db_user:YOUR_REAL_PASSWORD@cluster0.crz5bwq.mongodb.net/?retryWrites=true&w=majority

   let cachedClient = null;

   export default async function handler(req, res) {
     if (req.method !== 'POST') {
       return res.status(405).json({ error: 'Method not allowed' });
     }
     try {
       if (!cachedClient) {
         cachedClient = new MongoClient(uri);
         await cachedClient.connect();
       }
       const db = cachedClient.db('gympulse_saas');
       const collection = db.collection('interested_leads');
       const result = await collection.insertOne({
         ...req.body,
         createdAt: new Date()
       });
       return res.status(200).json({ ok: true, insertedId: result.insertedId });
     } catch (error) {
       return res.status(500).json({ ok: false, error: error.message });
     }
   }