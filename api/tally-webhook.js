// api/tally-webhook.js
// Vercel serverless function — receives Tally form submissions (POST)
// and serves them back to the CRM frontend (GET polling every 15s)

const submissionStore = [];

function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin',  '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, tally-signature');
}

function parseTally(payload) {
  const data   = payload.data || payload;
  const fields = data.fields  || payload.fields || [];
  const lead = {
    id:         `tally_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    source:     data.formName || payload.formName || 'Tally Form',
    formId:     data.formId   || null,
    receivedAt: Date.now(),
    status:     'new',
    name:       '',
    email:      '',
    phone:      '',
    fields:     {},
    raw:        payload,
  };
  fields.forEach(f => {
    const label = (f.label || f.key || '').trim();
    let   value = f.value;
    if (Array.isArray(value)) value = value.join(', ');
    value = String(value || '').trim();
    if (!value || !label) return;
    const low = label.toLowerCase();
    if (!lead.name  && (low.includes('name')  || low === 'full name'))                              lead.name  = value;
    if (!lead.email && low.includes('email'))                                                        lead.email = value;
    if (!lead.phone && (low.includes('phone') || low.includes('mobile') || low.includes('tel')))    lead.phone = value;
    lead.fields[label] = value;
  });
  return lead;
}

export default async function handler(req, res) {
  setCORS(res);

  // Preflight
  if (req.method === 'OPTIONS') return res.status(200).end();

  // GET — CRM frontend polls this every 15 seconds for new leads
  if (req.method === 'GET') {
    const since = parseInt(req.query.since || '0', 10);
    const newLeads = submissionStore.filter(l => l.receivedAt > since);
    return res.status(200).json({
      success: true,
      leads:   newLeads,
      total:   submissionStore.length,
    });
  }

  // POST — Tally sends form submissions here
  if (req.method === 'POST') {
    try {
      const payload = req.body;
      console.log('=== TALLY SUBMISSION ===');
      console.log('Time:', new Date().toISOString());
      console.log('Data:', JSON.stringify(payload, null, 2));

      const lead = parseTally(payload);
      submissionStore.unshift(lead);
      if (submissionStore.length > 500) submissionStore.splice(500);

      console.log('Lead saved:', lead.id, '| Store size:', submissionStore.length);

      return res.status(200).json({
        success:   true,
        message:   'Lead received successfully',
        leadId:    lead.id,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('Webhook error:', err);
      return res.status(500).json({ error: 'Server error', detail: err.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
