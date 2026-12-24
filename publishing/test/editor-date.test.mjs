import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// Exercise only the pure date parser, not browser UI or network access.
const source=await fs.readFile(new URL('../web/app.js',import.meta.url),'utf8');
const parser=source.slice(source.indexOf('function publicationDate('),source.indexOf('async function api('));
class FixedDate extends Date { static now(){return Date.parse('2026-12-24T00:00:00Z');} }
const parse=vm.runInNewContext(parser+';publicationDate',{Date:FixedDate});

test('editor accepts minute, second and fractional-second input as JST',()=>{
 assert.equal(parse('2026-12-25T12:00').toISOString(),'2026-12-25T03:00:00.000Z');
 assert.equal(parse('2026-12-25T12:00:00').toISOString(),'2026-12-25T03:00:00.000Z');
 assert.equal(parse('2026-12-25T12:00:01.25').toISOString(),'2026-12-25T03:00:01.250Z');
});
test('editor rejects missing, malformed, impossible and elapsed dates',()=>{
 for(const value of ['', '2026-12-25', '2026-12-25T12:00:00:00', '2027-02-29T00:00', '2027-04-31T00:00', '2027-01-01T24:00', '2000-09-30T00:00', '2026-12-24T09:00']) assert.throws(()=>parse(value));
});
test('editor preserves leap-day and next-month boundaries',()=>{
 assert.equal(parse('2028-02-29T00:00').toISOString(),'2028-02-28T15:00:00.000Z');
 assert.equal(parse('2027-01-01T00:00').toISOString(),'2026-12-31T15:00:00.000Z');
});
