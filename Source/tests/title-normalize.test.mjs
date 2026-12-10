import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {normalizedListingTitle}=loadTs(path.join(root,'src/seller/title-normalize.ts'));
test('Price mapping normalizes only punctuation and case, never makes fuzzy guesses',()=>{
  assert.equal(normalizedListingTitle('Peppermint Hot Cocoa Mix - Rich Chocolate'),normalizedListingTitle('PEPPERMINT hot cocoa mix -- rich chocolate'));
  assert.notEqual(normalizedListingTitle('Peppermint Hot Cocoa Mix'),normalizedListingTitle('Peppermint Cocoa Mix'));
});
