import { guard } from './_guard.js';
import { lta } from './_lta.js';

export default async function handler(req, res) {
  if (!guard(req, res, 'alerts', 120)) return;
  try {
    const { value } = await lta('TrainServiceAlerts');
    res.setHeader('Cache-Control', 's-maxage=60');
    res.json({ disrupted: value.Status === 2, messages: (value.Message || []).map((m) => m.Content) });
  } catch (e) {
    console.error(e.message);
    res.status(502).json({ error: 'Train status is unavailable' });
  }
}
