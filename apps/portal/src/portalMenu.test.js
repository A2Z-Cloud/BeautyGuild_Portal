import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./PortalView.jsx', import.meta.url), 'utf8');
const menu = source.slice(source.indexOf('const sections = ['), source.indexOf('function NavItems'));

test('the menu links to My registration and My business, each behind its own switch', () => {
  assert.match(menu, /label: 'My registration',\s+path: '\/my-registration'[^}]*INTEGRATIONS\.professionalRegister/);
  assert.match(menu, /label: 'My business',\s+path: '\/my-business'[^}]*INTEGRATIONS\.businessListings/);
});

test('Help is not in the menu while its page says Coming soon', () => {
  assert.doesNotMatch(menu, /label: 'Help'/);
});
