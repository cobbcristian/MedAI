// Usage: BLOB_READ_WRITE_TOKEN=... node scripts/export-waitlist.js > waitlist-export.csv
// (get the token with `vercel env pull .env.local`). Reads all private waitlist records.
const { list, get } = require('@vercel/blob');

async function main() {
  const rows = [];
  let cursor;
  do {
    const page = await list({ prefix: 'waitlist/', cursor });
    for (const b of page.blobs) {
      const r = await get(b.pathname, { access: 'private' });
      const text = await new Response(r.stream).text();
      rows.push(JSON.parse(text));
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const cols = ['createdAt', 'email', 'firstName', 'state', 'interestedTier', 'source'];
  const esc = (v) => '"' + String(v || '').replace(/"/g, '""') + '"';
  console.log(cols.join(','));
  rows.forEach((r) => console.log(cols.map((c) => esc(r[c])).join(',')));
}
main().catch((e) => { console.error(e); process.exit(1); });
