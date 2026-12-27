import { neon } from '@neondatabase/serverless';
export default async function handler(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) return res.status(503).json({ ok: false, database: 'not_configured' });
  try {
    const sql = neon(databaseUrl);
    const rows = await sql`SELECT current_database() AS database, current_schema() AS schema, now() AS checked_at`;
    return res.status(200).json({ ok: true, database: rows[0].database, schema: rows[0].schema, checkedAt: rows[0].checked_at, service: 'fatarna-database' });
  } catch (error) {
    console.error('Fatarna database health check failed:', error?.message || 'unknown error');
    return res.status(503).json({ ok: false, database: 'unavailable' });
  }
}
