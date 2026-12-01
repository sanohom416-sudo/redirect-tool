import { storeReady } from '../lib/store.js';
import { shortenerReady, shortenerLabel } from '../lib/shorten.js';
import { TEMPLATES, allowCustom } from '../lib/syncs.js';

export function config() {
  return {
    modes: ['redirect', 'page', 'short'],
    store: storeReady(),
    shortener: shortenerReady(),
    shortenerLabel: shortenerLabel(),
    secret: Boolean(process.env.REDIRECT_SECRET),
    sync: { templates: Object.keys(TEMPLATES).length, custom: allowCustom() },
    limits: { urls: 200, urlLength: 2048, ttlMax: 60 * 60 * 24 * 90, sync: 60 },
  };
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json(config());
}
