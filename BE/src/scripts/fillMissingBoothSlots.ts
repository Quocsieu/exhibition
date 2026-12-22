import path from 'node:path';
import { V28CatalogDatabase } from '../database/v28Database.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const targetArg = args.find((a) => a.startsWith('--target='));
const targetSlotsPerBooth = targetArg ? Math.max(1, Number(targetArg.split('=')[1]) || 6) : 6;
const dbArg = args.find((a) => a.startsWith('--db='));
const dbPath = dbArg
  ? path.resolve(dbArg.split('=')[1])
  : path.resolve(process.env.V28_DB_PATH || 'BE/data/v28_synced_dev/expo_v28_synced.db');

const db = new V28CatalogDatabase(dbPath);
try {
  const result = db.fillMissingBoothSlotsFromCachedProducts({
    targetSlotsPerBooth,
    dryRun,
  });
  console.log(JSON.stringify({ dbPath, ...result }, null, 2));
} finally {
  db.close();
}
