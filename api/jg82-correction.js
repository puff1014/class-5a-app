import { FieldValue } from 'firebase-admin/firestore';
import { getJg82Actor, getJg82Server, readJg82Request } from '../lib/jg82-server.js';
import { updateJg82Correction } from '../lib/jg82-correction.js';

export default async function handler(req, res) {
  const input = readJg82Request(req,res);
  if (!input) return;
  try {
    const service = getJg82Server();
    if (!service?.walletReady) return res.status(503).json({error:'service-unavailable'});
    const actor = await getJg82Actor(req,service);
    if (!actor) return res.status(401).json({error:'pin-required'});
    const result = await updateJg82Correction(service.db,input,actor,{
      deleteField:()=>FieldValue.delete(),serverTimestamp:()=>FieldValue.serverTimestamp(),now:()=>new Date(),
    });
    const {status,...data} = result;
    return res.status(status).json(data);
  } catch (error) {
    console.error('JG82 correction handler failed',error.code ?? error.name);
    return res.status(500).json({error:'correction-failed'});
  }
}
