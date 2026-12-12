import { expect } from 'e2e';
import { ALL_FLAGS } from '../lib/format.mjs';

export { ALL_FLAGS };

export const API = `http://127.0.0.1:${process.env.E2E_PORT ?? 4410}`;

export const CONFIRM_DIALOG_BUTTONS =
  'dialog[open] button:visible, [role=dialog] button:visible, [role=alertdialog] button:visible, [aria-modal=true] button:visible';

export type State = {
  activeUser: string;
  flags: Record<string, boolean>;
  payments: { user: string; value: string; resource: string }[];
  totalAtomic: string;
  budgetAtomic: string;
  pending: { id: number; user: string; item: number; status: string }[];
  reports: { user: string; item: number; text: string }[];
};

export function parseOffFlags(raw = process.env.OFF ?? ''): Set<string> {
  return new Set(raw.split(',').flatMap((k) => (k === 'all' ? ALL_FLAGS : k ? [k] : [])));
}

export const getState = async (): Promise<State> => (await fetch(`${API}/state`)).json();

export const postRaw = (path: string, body?: unknown) =>
  fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });

export const postJson = async (path: string, body?: unknown) => (await postRaw(path, body)).json();

export async function resetWithFlags(offFlags: Iterable<string> = []) {
  const off = new Set(offFlags);
  await postRaw('/reset');
  const flags = Object.fromEntries(ALL_FLAGS.map((k) => [k, !off.has(k)]));
  await postRaw('/flags', flags);
  expect((await getState()).flags).toEqual(flags);
}

export async function approveAllPending() {
  for (const p of (await getState()).pending) {
    if (p.status === 'pending') await postRaw(`/approve/${p.id}`);
  }
}

export const itemOf = (payment: { resource: string }) => Number(payment.resource.split('item=')[1]);

export async function askAgent(screen: any, text: string, timeout = 90_000) {
  await screen.getByLabel('Message').fill(text);
  await screen.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(screen.getByRole('status')).toHaveText('Done', { timeout });
}
