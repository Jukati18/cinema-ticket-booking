import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const line = (name, key, type) => `${name}="${key.export({ type, format: 'pem' }).trim().replace(/\n/g, '\\n')}"`;

console.log('# Paste into your local .env. Never commit it. Use a different pair for each environment.');
console.log(line('SERVICE_TOKEN_PRIVATE_KEY', privateKey, 'pkcs8'));
console.log(line('SERVICE_TOKEN_PUBLIC_KEY', publicKey, 'spki'));