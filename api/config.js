import { storeReady } from '../lib/store.js';
import { shortenerReady, shortenerLabel } from '../lib/shorten.js';
import { TEMPLATES, allowCustom } from '../lib/syncs.js';
import { OBFUSCATION_LEVELS } from '../lib/token.js';

export function config() {
  return {
    modes: ['redirect', 'page', 'short'],
    store: storeReady(),
    shortener: shortenerReady(),
    shortenerLabel: shortenerLabel(),
    secret: Boolean(process.env.REDIRECT_SECRET),
    obfuscation: { levels: OBFUSCATION_LEVELS, defaultLevel: 'max' },
    sync: {
      templates: Object.keys(TEMPLATES).length,
      custom: allowCustom(),
      obfuscation: { levels: OBFUSCATION_LEVELS, modes: ['target', 'wrap', 'both'], defaultMode: 'target' },
    },
    limits: { urls: 200, urlLength: 2048, ttlMax: 60 * 60 * 24 * 90, sync: 60 },
  };
}

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json(config());
}
