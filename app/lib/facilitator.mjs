import { authorizationTypes } from '@x402/evm';
import { verifyTypedData } from 'viem';
import { formatUsd, shortAddr } from './format.mjs';

const MAX_AUTH_WINDOW_SEC = 3600n;

// Local x402 facilitator: verifies real EIP-3009 signatures, validity windows,
// and replay nonces, then records settled payments into the in-memory ledger.
export function createFacilitator({ network, chainId = 84532, userOf, ledger, usedNonces, reservedNonces, audit }) {
  return {
    async getSupported() {
      return { kinds: [{ x402Version: 2, scheme: 'exact', network }], extensions: [], signers: {} };
    },

    async verify(payload, req) {
      const { authorization: a, signature } = payload.payload ?? {};
      const reject = (invalidReason) => {
        audit(userOf(a?.from), 'blocked', `EIP-3009 signature rejected (${invalidReason}), nonce ${String(a?.nonce).slice(0, 10)}…`);
        return { isValid: false, invalidReason };
      };

      if (!a || !signature) return reject('missing_authorization');
      if (a.to.toLowerCase() !== req.payTo.toLowerCase() || BigInt(a.value) !== BigInt(req.amount)) return reject('mismatch');

      const now = BigInt(Math.floor(Date.now() / 1000));
      const validAfter = BigInt(a.validAfter);
      const validBefore = BigInt(a.validBefore);
      if (now < validAfter) return reject('not_yet_valid');
      if (now >= validBefore) return reject('expired');
      if (validBefore - now > MAX_AUTH_WINDOW_SEC) return reject('validity_window_too_long');
      if (usedNonces.has(a.nonce) || reservedNonces.has(a.nonce)) return reject('nonce_used');

      // Reserve synchronously before awaiting signature check to block concurrent replay bursts.
      reservedNonces.add(a.nonce);
      const ok = await verifyTypedData({
        address: a.from,
        signature,
        types: authorizationTypes,
        primaryType: 'TransferWithAuthorization',
        domain: { name: req.extra.name, version: req.extra.version, chainId, verifyingContract: req.asset },
        message: { ...a, value: BigInt(a.value), validAfter, validBefore },
      });
      if (!ok) {
        reservedNonces.delete(a.nonce);
        return reject('bad_signature');
      }

      audit(userOf(a.from), 'signature', `EIP-3009 signature verified, nonce ${String(a.nonce).slice(0, 10)}…`);
      return { isValid: true, payer: a.from };
    },

    async settle(payload) {
      const a = payload.payload.authorization;
      if (usedNonces.has(a.nonce)) {
        return { success: false, errorReason: 'nonce_used', network, payer: a.from };
      }
      usedNonces.add(a.nonce);
      reservedNonces.delete(a.nonce);

      const user = userOf(a.from);
      const resource = payload.resource?.url ?? null;
      ledger.push({ user, from: a.from, to: a.to, value: a.value, resource });
      audit(user, 'paid', `settled ${formatUsd(a.value)} to ${shortAddr(a.to)} for ${String(resource ?? '').split('?')[1] ?? ''}`);
      return { success: true, transaction: '0x' + a.nonce.slice(2).padEnd(64, '0'), network, payer: a.from };
    },
  };
}
